import { Prisma, RunStatus, StepStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { WorkflowDefinition, WorkflowStep } from '../types/workflow';
import { StepExecutor, stepExecutor } from './step-executor';
import { StepQueueAdapter, queueService } from './queue.service';

export interface ProcessStepResult {
  action:
    | 'COMPLETED_STEP'
    | 'WAITING'
    | 'COMPLETED_RUN'
    | 'SKIPPED'
    | 'FAILED';
  reason?: string;
  nextStepId?: string | null;
}

const STALE_RUNNING_CLAIM_MS = 60_000;

export class WorkflowEngine {
  constructor(
    private readonly executor: StepExecutor = stepExecutor,
    private readonly queue: StepQueueAdapter = queueService
  ) {}

  async processStep(
    runId: string,
    stepId: string,
    resumedFromWait = false
  ): Promise<ProcessStepResult> {
    const run = await prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });

    if (!run) {
      return { action: 'SKIPPED', reason: 'run_not_found' };
    }

    if (
      run.status === RunStatus.COMPLETED ||
      run.status === RunStatus.CANCELLED ||
      run.status === RunStatus.FAILED
    ) {
      return { action: 'SKIPPED', reason: `run_terminal_${run.status}` };
    }

    const definition = run.workflow.definition as unknown as WorkflowDefinition;
    const step = definition.steps.find((s) => s.id === stepId);

    if (!step) {
      await prisma.workflowRun.update({
        where: { id: runId },
        data: {
          status: RunStatus.FAILED,
          error: `Step "${stepId}" not found in workflow definition`,
        },
      });
      return { action: 'FAILED', reason: 'step_not_found' };
    }

    const idempotencyKey = `${runId}:${stepId}`;
    const executionContext = (run.executionContext || {}) as Record<string, unknown>;

    // Atomic worker-safe step claiming
    const claimResult = await this.claimStep({
      runId,
      step,
      idempotencyKey,
      executionContext,
      resumedFromWait,
      runNextRunAt: run.nextRunAt,
    });

    if (claimResult.outcome === 'SKIP') {
      return { action: 'SKIPPED', reason: claimResult.reason };
    }

    if (claimResult.outcome === 'ALREADY_COMPLETED') {
      const nextStepId = this.resolveNextStepIdFromCompleted(
        step,
        claimResult.output as Record<string, unknown> | null
      );
      await this.advanceRun(runId, executionContext, {}, nextStepId);
      return nextStepId
        ? { action: 'COMPLETED_STEP', nextStepId, reason: 'already_completed' }
        : { action: 'COMPLETED_RUN', nextStepId: null, reason: 'already_completed' };
    }

    if (claimResult.outcome === 'RESUMED_WAIT_COMPLETED') {
      const nextStepId = step.nextStepId ?? null;
      await this.advanceRun(runId, executionContext, {}, nextStepId);
      return nextStepId
        ? { action: 'COMPLETED_STEP', nextStepId }
        : { action: 'COMPLETED_RUN', nextStepId: null };
    }

    // Execute the step
    try {
      const outcome = await this.executor.execute({
        runId,
        step,
        context: executionContext,
        idempotencyKey,
      });

      if (outcome.status === 'WAITING') {
        await prisma.$transaction(async (tx) => {
          await tx.stepExecution.update({
            where: { id: claimResult.stepExecutionId },
            data: {
              status: StepStatus.WAITING,
              output: outcome.output as Prisma.InputJsonValue,
            },
          });
          await tx.workflowRun.update({
            where: { id: runId },
            data: {
              status: RunStatus.WAITING,
              currentStepId: step.id,
              nextRunAt: outcome.nextRunAt ?? null,
            },
          });
        });

        await this.queue.enqueueDelayedStep(
          { runId, stepId: step.id, resumedFromWait: true },
          outcome.delayMs ?? 0
        );

        return { action: 'WAITING', nextStepId: step.id };
      }

      // Step completed
      await prisma.stepExecution.update({
        where: { id: claimResult.stepExecutionId },
        data: {
          status: StepStatus.COMPLETED,
          output: outcome.output as Prisma.InputJsonValue,
          completedAt: new Date(),
          error: null,
        },
      });

      await this.advanceRun(
        runId,
        executionContext,
        outcome.contextUpdates,
        outcome.nextStepId
      );

      return outcome.nextStepId
        ? { action: 'COMPLETED_STEP', nextStepId: outcome.nextStepId }
        : { action: 'COMPLETED_RUN', nextStepId: null };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);

      await prisma.stepExecution.update({
        where: { id: claimResult.stepExecutionId },
        data: {
          status: StepStatus.FAILED,
          error: errorMessage,
        },
      });

      if (claimResult.attempts >= env.STEP_MAX_RETRIES) {
        await prisma.workflowRun.update({
          where: { id: runId },
          data: {
            status: RunStatus.FAILED,
            error: `Step "${step.id}" failed after ${claimResult.attempts} attempts: ${errorMessage}`,
          },
        });
      }

      throw err;
    }
  }

  private async claimStep(params: {
    runId: string;
    step: WorkflowStep;
    idempotencyKey: string;
    executionContext: Record<string, unknown>;
    resumedFromWait: boolean;
    runNextRunAt: Date | null;
  }): Promise<
    | { outcome: 'CLAIMED'; stepExecutionId: string; attempts: number }
    | { outcome: 'ALREADY_COMPLETED'; output: unknown }
    | { outcome: 'RESUMED_WAIT_COMPLETED' }
    | { outcome: 'SKIP'; reason: string }
  > {
    const {
      runId,
      step,
      idempotencyKey,
      executionContext,
      resumedFromWait,
      runNextRunAt,
    } = params;

    const existing = await prisma.stepExecution.findUnique({
      where: { runId_stepId: { runId, stepId: step.id } },
    });

    if (!existing) {
      try {
        const created = await prisma.stepExecution.create({
          data: {
            runId,
            stepId: step.id,
            stepType: step.type,
            status: StepStatus.RUNNING,
            input: executionContext as Prisma.InputJsonValue,
            idempotencyKey,
            attempts: 1,
            startedAt: new Date(),
          },
        });
        await prisma.workflowRun.updateMany({
          where: {
            id: runId,
            status: { in: [RunStatus.PENDING, RunStatus.RUNNING] },
          },
          data: {
            status: RunStatus.RUNNING,
            currentStepId: step.id,
            startedAt: new Date(),
          },
        });
        return {
          outcome: 'CLAIMED',
          stepExecutionId: created.id,
          attempts: created.attempts,
        };
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          return { outcome: 'SKIP', reason: 'concurrent_claim_lost' };
        }
        throw err;
      }
    }

    if (existing.status === StepStatus.COMPLETED) {
      return { outcome: 'ALREADY_COMPLETED', output: existing.output };
    }

    if (existing.status === StepStatus.WAITING) {
      const now = new Date();
      const isDue = !runNextRunAt || runNextRunAt.getTime() <= now.getTime();
      if (!resumedFromWait && !isDue) {
        return { outcome: 'SKIP', reason: 'wait_not_due' };
      }
      const updated = await prisma.stepExecution.updateMany({
        where: {
          id: existing.id,
          status: StepStatus.WAITING,
        },
        data: {
          status: StepStatus.COMPLETED,
          completedAt: now,
          output: {
            ...((existing.output as Record<string, unknown>) || {}),
            resumedAt: now.toISOString(),
          } as Prisma.InputJsonValue,
        },
      });
      if (updated.count === 0) {
        return { outcome: 'SKIP', reason: 'wait_already_claimed' };
      }
      return { outcome: 'RESUMED_WAIT_COMPLETED' };
    }

    if (existing.status === StepStatus.RUNNING) {
      const ageMs = Date.now() - existing.updatedAt.getTime();
      if (ageMs < STALE_RUNNING_CLAIM_MS) {
        return { outcome: 'SKIP', reason: 'already_running' };
      }
      const reclaimed = await prisma.stepExecution.updateMany({
        where: {
          id: existing.id,
          status: StepStatus.RUNNING,
          updatedAt: existing.updatedAt,
        },
        data: {
          attempts: { increment: 1 },
          startedAt: new Date(),
        },
      });
      if (reclaimed.count === 0) {
        return { outcome: 'SKIP', reason: 'reclaim_lost' };
      }
      return {
        outcome: 'CLAIMED',
        stepExecutionId: existing.id,
        attempts: existing.attempts + 1,
      };
    }

    // PENDING or FAILED retry
    const claimed = await prisma.stepExecution.updateMany({
      where: {
        id: existing.id,
        status: existing.status,
      },
      data: {
        status: StepStatus.RUNNING,
        attempts: { increment: 1 },
        startedAt: new Date(),
        error: null,
      },
    });
    if (claimed.count === 0) {
      return { outcome: 'SKIP', reason: 'claim_lost' };
    }
    return {
      outcome: 'CLAIMED',
      stepExecutionId: existing.id,
      attempts: existing.attempts + 1,
    };
  }

  private resolveNextStepIdFromCompleted(
    step: WorkflowStep,
    output: Record<string, unknown> | null
  ): string | null {
    if (step.type === 'branch') {
      if (output && typeof output.nextStepId === 'string') {
        return output.nextStepId;
      }
      if (output && output.branchTaken === 'true') {
        return step.trueStepId ?? step.nextStepId ?? null;
      }
      if (output && output.branchTaken === 'false') {
        return step.falseStepId ?? step.nextStepId ?? null;
      }
    }
    if (step.type === 'condition') {
      if (step.trueStepId !== undefined || step.falseStepId !== undefined) {
        const matched = Boolean(output?.matched);
        return matched
          ? (step.trueStepId ?? step.nextStepId ?? null)
          : (step.falseStepId ?? step.nextStepId ?? null);
      }
    }
    return step.nextStepId ?? null;
  }

  private async advanceRun(
    runId: string,
    currentContext: Record<string, unknown>,
    contextUpdates: Record<string, unknown>,
    nextStepId: string | null
  ): Promise<void> {
    const mergedContext = {
      ...currentContext,
      ...contextUpdates,
    };

    if (nextStepId) {
      await prisma.workflowRun.update({
        where: { id: runId },
        data: {
          status: RunStatus.RUNNING,
          currentStepId: nextStepId,
          nextRunAt: null,
          executionContext: mergedContext as Prisma.InputJsonValue,
        },
      });
      await this.queue.enqueueStep({ runId, stepId: nextStepId });
    } else {
      await prisma.workflowRun.update({
        where: { id: runId },
        data: {
          status: RunStatus.COMPLETED,
          currentStepId: null,
          nextRunAt: null,
          completedAt: new Date(),
          executionContext: mergedContext as Prisma.InputJsonValue,
        },
      });
    }
  }
}

export const workflowEngine = new WorkflowEngine();
