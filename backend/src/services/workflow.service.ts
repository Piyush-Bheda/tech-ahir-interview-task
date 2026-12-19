import { Prisma, WorkflowStatus, TriggerType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { WorkflowDefinition } from '../types/workflow';
import {
  createWorkflowSchema,
  updateWorkflowSchema,
  validateWorkflowDefinitionGraph,
} from '../utils/workflow-validator';

export class ValidationError extends Error {
  constructor(
    message: string,
    public readonly details: string[] = []
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class WorkflowService {
  async listWorkflows() {
    const workflows = await prisma.workflow.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { runs: true },
        },
        runs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            createdAt: true,
            completedAt: true,
          },
        },
      },
    });

    return workflows.map((wf) => ({
      ...wf,
      lastRun: wf.runs[0] || null,
      totalRuns: wf._count.runs,
    }));
  }

  async getWorkflowById(id: string) {
    const workflow = await prisma.workflow.findUnique({
      where: { id },
      include: {
        _count: {
          select: { runs: true },
        },
      },
    });
    if (!workflow) {
      throw new NotFoundError(`Workflow "${id}" not found`);
    }
    return workflow;
  }

  async createWorkflow(input: unknown) {
    const parsed = createWorkflowSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        'Invalid workflow payload',
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
      );
    }

    const graphCheck = validateWorkflowDefinitionGraph(parsed.data.definition);
    if (!graphCheck.valid) {
      throw new ValidationError('Invalid workflow definition', graphCheck.errors);
    }

    return prisma.workflow.create({
      data: {
        name: parsed.data.name,
        description: parsed.data.description,
        triggerType: parsed.data.triggerType as TriggerType,
        status: parsed.data.status as WorkflowStatus,
        definition: graphCheck.data as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async updateWorkflow(id: string, input: unknown) {
    await this.getWorkflowById(id);

    const parsed = updateWorkflowSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError(
        'Invalid workflow update payload',
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
      );
    }

    let validatedDefinition: WorkflowDefinition | undefined;
    if (parsed.data.definition !== undefined) {
      const graphCheck = validateWorkflowDefinitionGraph(parsed.data.definition);
      if (!graphCheck.valid) {
        throw new ValidationError('Invalid workflow definition', graphCheck.errors);
      }
      validatedDefinition = graphCheck.data;
    }

    return prisma.workflow.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description }
          : {}),
        ...(parsed.data.triggerType !== undefined
          ? { triggerType: parsed.data.triggerType as TriggerType }
          : {}),
        ...(parsed.data.status !== undefined
          ? { status: parsed.data.status as WorkflowStatus }
          : {}),
        ...(validatedDefinition !== undefined
          ? { definition: validatedDefinition as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
  }

  async updateWorkflowStatus(id: string, status: WorkflowStatus) {
    await this.getWorkflowById(id);
    if (!['DRAFT', 'ACTIVE', 'INACTIVE'].includes(status)) {
      throw new ValidationError(`Invalid status "${status}"`);
    }
    return prisma.workflow.update({
      where: { id },
      data: { status },
    });
  }

  async deleteWorkflow(id: string) {
    await this.getWorkflowById(id);
    await prisma.workflow.delete({ where: { id } });
    return { deleted: true, id };
  }
}

export const workflowService = new WorkflowService();
