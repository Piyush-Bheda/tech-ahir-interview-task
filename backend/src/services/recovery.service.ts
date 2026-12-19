import { RunStatus, StepStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { WorkflowDefinition } from '../types/workflow';
import { StepQueueAdapter, queueService } from './queue.service';

export interface RecoverySummary {
  scannedRuns: number;
  resumedPendingOrRunning: number;
  resumedWaitingDue: number;
  rescheduledWaitingFuture: number;
}

export class RecoveryService {
  constructor(private readonly queue: StepQueueAdapter = queueService) {}

  /**
   * Scans PostgreSQL (the durable source of truth) for incomplete workflow runs
   * and re-enqueues their next executable or waiting steps.
   * Safe to run on startup and periodically.
   */
  async recoverIncompleteRuns(now: Date = new Date()): Promise<RecoverySummary> {
    const incompleteRuns = await prisma.workflowRun.findMany({
      where: {
        status: {
          in: [RunStatus.PENDING, RunStatus.RUNNING, RunStatus.WAITING],
        },
      },
      include: {
        workflow: true,
        stepExecutions: true,
      },
    });

    const summary: RecoverySummary = {
      scannedRuns: incompleteRuns.length,
      resumedPendingOrRunning: 0,
      resumedWaitingDue: 0,
      rescheduledWaitingFuture: 0,
    };

    for (const run of incompleteRuns) {
      const definition = run.workflow.definition as unknown as WorkflowDefinition;
      const targetStepId = run.currentStepId || definition.startStepId;

      if (!targetStepId) {
        continue;
      }

      if (run.status === RunStatus.WAITING) {
        const nextRunAt = run.nextRunAt;
        if (!nextRunAt || nextRunAt.getTime() <= now.getTime()) {
          // Wait timer expired while server was down -> execute immediately
          await this.queue.enqueueStep({
            runId: run.id,
            stepId: targetStepId,
            resumedFromWait: true,
          });
          summary.resumedWaitingDue += 1;
        } else {
          // Wait timer still in the future -> reschedule for remaining delay
          const remainingMs = Math.max(0, nextRunAt.getTime() - now.getTime());
          await this.queue.enqueueDelayedStep(
            {
              runId: run.id,
              stepId: targetStepId,
              resumedFromWait: true,
            },
            remainingMs
          );
          summary.rescheduledWaitingFuture += 1;
        }
        continue;
      }

      // PENDING or RUNNING:
      // If the currentStepId's StepExecution was left in RUNNING (crash mid-step),
      // reset it to PENDING so it can be cleanly claimed without waiting for stale timeout.
      const currentExec = run.stepExecutions.find(
        (se) => se.stepId === targetStepId
      );
      if (currentExec && currentExec.status === StepStatus.RUNNING) {
        await prisma.stepExecution.updateMany({
          where: {
            id: currentExec.id,
            status: StepStatus.RUNNING,
          },
          data: {
            status: StepStatus.PENDING,
          },
        });
      }

      await this.queue.enqueueStep({
        runId: run.id,
        stepId: targetStepId,
      });
      summary.resumedPendingOrRunning += 1;
    }

    return summary;
  }
}

export const recoveryService = new RecoveryService();
