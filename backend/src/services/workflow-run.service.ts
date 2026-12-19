import { Prisma, RunStatus, WorkflowStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { WorkflowDefinition } from '../types/workflow';
import { StepQueueAdapter, queueService } from './queue.service';
import { NotFoundError, ValidationError } from './workflow.service';

export class WorkflowRunService {
  constructor(private readonly queue: StepQueueAdapter = queueService) {}

  async triggerWorkflow(
    workflowId: string,
    payload: Record<string, unknown>,
    options: { allowInactiveForTest?: boolean } = {}
  ) {
    const workflow = await prisma.workflow.findUnique({
      where: { id: workflowId },
    });

    if (!workflow) {
      throw new NotFoundError(`Workflow "${workflowId}" not found`);
    }

    if (!options.allowInactiveForTest && workflow.status !== WorkflowStatus.ACTIVE) {
      throw new ValidationError(
        `Workflow "${workflow.name}" is ${workflow.status}. Activate it before triggering, or use the test endpoint.`
      );
    }

    const definition = workflow.definition as unknown as WorkflowDefinition;
    if (!definition?.startStepId) {
      throw new ValidationError('Workflow definition is missing startStepId');
    }

    const run = await prisma.workflowRun.create({
      data: {
        workflowId: workflow.id,
        status: RunStatus.PENDING,
        currentStepId: definition.startStepId,
        triggerPayload: payload as Prisma.InputJsonValue,
        executionContext: {
          ...payload,
          _triggerType: workflow.triggerType,
          _isTestRun: Boolean(options.allowInactiveForTest),
        } as Prisma.InputJsonValue,
      },
    });

    await this.queue.enqueueStep({
      runId: run.id,
      stepId: definition.startStepId,
    });

    return run;
  }

  async listRuns(filters?: { workflowId?: string; status?: RunStatus; limit?: number }) {
    return prisma.workflowRun.findMany({
      where: {
        ...(filters?.workflowId ? { workflowId: filters.workflowId } : {}),
        ...(filters?.status ? { status: filters.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: filters?.limit ?? 100,
      include: {
        workflow: {
          select: {
            id: true,
            name: true,
            triggerType: true,
          },
        },
        _count: {
          select: {
            stepExecutions: true,
            messages: true,
          },
        },
      },
    });
  }

  async getRunById(runId: string) {
    const run = await prisma.workflowRun.findUnique({
      where: { id: runId },
      include: {
        workflow: true,
        stepExecutions: {
          orderBy: { createdAt: 'asc' },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!run) {
      throw new NotFoundError(`WorkflowRun "${runId}" not found`);
    }

    return run;
  }

  async getRunSteps(runId: string) {
    await this.getRunById(runId);
    return prisma.stepExecution.findMany({
      where: { runId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getDashboardStats() {
    const [
      totalWorkflows,
      activeWorkflows,
      totalExecutions,
      successfulExecutions,
      failedExecutions,
      waitingExecutions,
      runningExecutions,
      recentRuns,
      totalMessages,
    ] = await Promise.all([
      prisma.workflow.count(),
      prisma.workflow.count({ where: { status: WorkflowStatus.ACTIVE } }),
      prisma.workflowRun.count(),
      prisma.workflowRun.count({ where: { status: RunStatus.COMPLETED } }),
      prisma.workflowRun.count({ where: { status: RunStatus.FAILED } }),
      prisma.workflowRun.count({ where: { status: RunStatus.WAITING } }),
      prisma.workflowRun.count({
        where: { status: { in: [RunStatus.PENDING, RunStatus.RUNNING] } },
      }),
      this.listRuns({ limit: 10 }),
      prisma.message.count({ where: { status: 'SENT' } }),
    ]);

    return {
      totalWorkflows,
      activeWorkflows,
      totalExecutions,
      successfulExecutions,
      failedExecutions,
      waitingExecutions,
      runningExecutions,
      totalMessages,
      recentRuns,
    };
  }
}

export const workflowRunService = new WorkflowRunService();
