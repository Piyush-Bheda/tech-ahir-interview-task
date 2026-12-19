import { Prisma } from '@prisma/client';
import crypto from 'crypto';

/**
 * Stateful in-memory Prisma double that enforces unique constraints (P2002),
 * atomic updateMany preconditions, and transactions so that concurrency,
 * crash recovery, and idempotency invariants can be tested deterministically.
 */
export function createMockPrisma() {
  const workflows = new Map<string, any>();
  const workflowRuns = new Map<string, any>();
  const stepExecutions = new Map<string, any>();
  const messages = new Map<string, any>();

  const makeP2002 = (target: string[]) =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '5.22.0',
      meta: { target },
    });

  function reset() {
    workflows.clear();
    workflowRuns.clear();
    stepExecutions.clear();
    messages.clear();
  }

  const client: any = {
    reset,
    _stores: { workflows, workflowRuns, stepExecutions, messages },

    workflow: {
      create: async ({ data }: any) => {
        const now = new Date();
        const wf = {
          id: data.id || crypto.randomUUID(),
          name: data.name,
          description: data.description || '',
          triggerType: data.triggerType,
          definition: data.definition,
          status: data.status || 'DRAFT',
          createdAt: now,
          updatedAt: now,
        };
        workflows.set(wf.id, wf);
        return wf;
      },
      findUnique: async ({ where }: any) => workflows.get(where.id) || null,
    },

    workflowRun: {
      create: async ({ data }: any) => {
        const now = new Date();
        const run = {
          id: data.id || crypto.randomUUID(),
          workflowId: data.workflowId,
          status: data.status || 'PENDING',
          currentStepId: data.currentStepId ?? null,
          triggerPayload: data.triggerPayload,
          executionContext: data.executionContext || {},
          nextRunAt: data.nextRunAt ?? null,
          startedAt: data.startedAt ?? null,
          completedAt: data.completedAt ?? null,
          error: data.error ?? null,
          createdAt: now,
          updatedAt: now,
        };
        workflowRuns.set(run.id, run);
        return run;
      },
      findUnique: async ({ where, include }: any) => {
        const run = workflowRuns.get(where.id);
        if (!run) return null;
        const result: any = { ...run };
        if (include?.workflow) {
          result.workflow = workflows.get(run.workflowId) || null;
        }
        if (include?.stepExecutions) {
          result.stepExecutions = Array.from(stepExecutions.values()).filter(
            (s) => s.runId === run.id
          );
        }
        if (include?.messages) {
          result.messages = Array.from(messages.values()).filter(
            (m) => m.runId === run.id
          );
        }
        return result;
      },
      findMany: async ({ where, include }: any) => {
        let list = Array.from(workflowRuns.values());
        if (where?.status?.in) {
          list = list.filter((r) => where.status.in.includes(r.status));
        }
        return list.map((r) => ({
          ...r,
          ...(include?.workflow ? { workflow: workflows.get(r.workflowId) } : {}),
          ...(include?.stepExecutions
            ? {
                stepExecutions: Array.from(stepExecutions.values()).filter(
                  (s) => s.runId === r.id
                ),
              }
            : {}),
        }));
      },
      update: async ({ where, data }: any) => {
        const run = workflowRuns.get(where.id);
        if (!run) throw new Error('Run not found');
        const updated = { ...run, ...data, updatedAt: new Date() };
        workflowRuns.set(where.id, updated);
        return updated;
      },
      updateMany: async ({ where, data }: any) => {
        const run = workflowRuns.get(where.id);
        if (!run) return { count: 0 };
        if (where.status?.in && !where.status.in.includes(run.status)) {
          return { count: 0 };
        }
        const updated = { ...run, ...data, updatedAt: new Date() };
        workflowRuns.set(where.id, updated);
        return { count: 1 };
      },
    },

    stepExecution: {
      findUnique: async ({ where }: any) => {
        if (where.id) return stepExecutions.get(where.id) || null;
        if (where.runId_stepId) {
          return (
            Array.from(stepExecutions.values()).find(
              (s) =>
                s.runId === where.runId_stepId.runId &&
                s.stepId === where.runId_stepId.stepId
            ) || null
          );
        }
        return null;
      },
      create: async ({ data }: any) => {
        for (const existing of stepExecutions.values()) {
          if (
            existing.idempotencyKey === data.idempotencyKey ||
            (existing.runId === data.runId && existing.stepId === data.stepId)
          ) {
            throw makeP2002(['runId', 'stepId']);
          }
        }
        const now = new Date();
        const rec = {
          id: data.id || crypto.randomUUID(),
          runId: data.runId,
          stepId: data.stepId,
          stepType: data.stepType,
          status: data.status || 'PENDING',
          input: data.input ?? null,
          output: data.output ?? null,
          idempotencyKey: data.idempotencyKey,
          attempts: data.attempts ?? 0,
          startedAt: data.startedAt ?? null,
          completedAt: data.completedAt ?? null,
          error: data.error ?? null,
          createdAt: now,
          updatedAt: now,
        };
        stepExecutions.set(rec.id, rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const rec = stepExecutions.get(where.id);
        if (!rec) throw new Error('StepExecution not found');
        const updated = { ...rec, ...data, updatedAt: new Date() };
        stepExecutions.set(where.id, updated);
        return updated;
      },
      updateMany: async ({ where, data }: any) => {
        const rec = stepExecutions.get(where.id);
        if (!rec) return { count: 0 };
        if (where.status !== undefined && rec.status !== where.status) {
          return { count: 0 };
        }
        if (
          where.updatedAt !== undefined &&
          rec.updatedAt.getTime() !== new Date(where.updatedAt).getTime()
        ) {
          return { count: 0 };
        }
        const nextAttempts =
          data.attempts?.increment !== undefined
            ? rec.attempts + data.attempts.increment
            : (data.attempts ?? rec.attempts);
        const updated = {
          ...rec,
          ...data,
          attempts: nextAttempts,
          updatedAt: new Date(),
        };
        stepExecutions.set(where.id, updated);
        return { count: 1 };
      },
    },

    message: {
      findUnique: async ({ where }: any) => {
        if (where.id) return messages.get(where.id) || null;
        if (where.idempotencyKey) {
          return (
            Array.from(messages.values()).find(
              (m) => m.idempotencyKey === where.idempotencyKey
            ) || null
          );
        }
        return null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const found = await client.message.findUnique({ where });
        if (!found) throw new Error('Message not found');
        return found;
      },
      create: async ({ data }: any) => {
        for (const existing of messages.values()) {
          if (existing.idempotencyKey === data.idempotencyKey) {
            throw makeP2002(['idempotencyKey']);
          }
        }
        const rec = {
          id: data.id || crypto.randomUUID(),
          runId: data.runId,
          stepId: data.stepId,
          idempotencyKey: data.idempotencyKey,
          recipient: data.recipient,
          subject: data.subject,
          content: data.content,
          status: data.status || 'PENDING',
          sentAt: data.sentAt ?? null,
          createdAt: new Date(),
        };
        messages.set(rec.id, rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const rec = messages.get(where.id);
        if (!rec) throw new Error('Message not found');
        const updated = { ...rec, ...data };
        messages.set(where.id, updated);
        return updated;
      },
    },

    $transaction: async (fn: (tx: any) => Promise<any>) => fn(client),
  };

  return client;
}
