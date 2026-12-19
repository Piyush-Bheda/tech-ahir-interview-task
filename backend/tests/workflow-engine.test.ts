import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockPrisma } from './helpers/mock-prisma';

vi.mock('../src/config/prisma', async () => {
  const { createMockPrisma: createMock } = await import('./helpers/mock-prisma');
  return {
    prisma: createMock(),
  };
});

import { prisma as mockedPrisma } from '../src/config/prisma';
const mockPrisma = mockedPrisma as unknown as ReturnType<typeof createMockPrisma>;

import { evaluateCondition } from '../src/services/condition-evaluator';
import { calculateWaitSchedule } from '../src/services/wait-scheduler';
import { validateWorkflowDefinitionGraph } from '../src/utils/workflow-validator';
import { WorkflowEngine } from '../src/services/workflow-engine';
import { RecoveryService } from '../src/services/recovery.service';
import { StepExecutor } from '../src/services/step-executor';
import { StepQueueAdapter } from '../src/services/queue.service';
import { StepJobPayload, WorkflowDefinition } from '../src/types/workflow';

class InMemoryTestQueue implements StepQueueAdapter {
  public immediateJobs: StepJobPayload[] = [];
  public delayedJobs: Array<{ payload: StepJobPayload; delayMs: number }> = [];

  async enqueueStep(payload: StepJobPayload): Promise<void> {
    this.immediateJobs.push(payload);
  }

  async enqueueDelayedStep(payload: StepJobPayload, delayMs: number): Promise<void> {
    this.delayedJobs.push({ payload, delayMs });
  }

  async close(): Promise<void> {}
}

async function drainQueue(engine: WorkflowEngine, queue: InMemoryTestQueue) {
  while (queue.immediateJobs.length > 0) {
    const job = queue.immediateJobs.shift()!;
    await engine.processStep(job.runId, job.stepId, Boolean(job.resumedFromWait));
  }
}

describe('Workflow Automation Engine — Core Scenarios', () => {
  let queue: InMemoryTestQueue;
  let engine: WorkflowEngine;
  let recovery: RecoveryService;

  beforeEach(() => {
    mockPrisma.reset();
    queue = new InMemoryTestQueue();
    engine = new WorkflowEngine(new StepExecutor(), queue);
    recovery = new RecoveryService(queue);
  });

  // 1. A workflow executes all steps successfully.
  it('1. executes all sequential steps in a workflow successfully', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'step_task',
      steps: [
        {
          id: 'step_task',
          name: 'Prepare Order',
          type: 'task',
          config: { taskName: 'prepare_order' },
          nextStepId: 'step_msg',
        },
        {
          id: 'step_msg',
          name: 'Send Confirmation',
          type: 'message',
          config: {
            recipient: '{{customerEmail}}',
            subject: 'Order {{orderId}} Confirmed',
            content: 'Hi {{customerName}}, your order is ready.',
          },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: {
        name: 'Order Confirmation',
        triggerType: 'new_order',
        status: 'ACTIVE',
        definition: def,
      },
    });

    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'PENDING',
        currentStepId: 'step_task',
        triggerPayload: { orderId: 'ORD-1', customerEmail: 'a@test.com', customerName: 'Alice' },
        executionContext: { orderId: 'ORD-1', customerEmail: 'a@test.com', customerName: 'Alice' },
      },
    });

    await queue.enqueueStep({ runId: run.id, stepId: 'step_task' });
    await drainQueue(engine, queue);

    const finalRun = await mockPrisma.workflowRun.findUnique({
      where: { id: run.id },
      include: { stepExecutions: true, messages: true },
    });

    expect(finalRun.status).toBe('COMPLETED');
    expect(finalRun.stepExecutions).toHaveLength(2);
    expect(finalRun.stepExecutions.every((s: any) => s.status === 'COMPLETED')).toBe(true);
    expect(finalRun.messages).toHaveLength(1);
    expect(finalRun.messages[0].subject).toBe('Order ORD-1 Confirmed');
    expect(finalRun.messages[0].status).toBe('SENT');
  });

  // 2. A condition evaluates to true.
  it('2. evaluates condition to true for matching operators', () => {
    expect(
      evaluateCondition({ field: 'amount', operator: 'greater_than', value: 500 }, { amount: 750 })
        .matched
    ).toBe(true);

    expect(
      evaluateCondition(
        { field: 'customer.tier', operator: 'equal_to', value: 'vip' },
        { customer: { tier: 'vip' } }
      ).matched
    ).toBe(true);

    expect(
      evaluateCondition(
        { field: 'notes', operator: 'contains', value: 'urgent' },
        { notes: 'Please handle URGENT delivery' }
      ).matched
    ).toBe(true);
  });

  // 3. A condition evaluates to false.
  it('3. evaluates condition to false when criteria are not met', () => {
    expect(
      evaluateCondition({ field: 'amount', operator: 'greater_than', value: 500 }, { amount: 250 })
        .matched
    ).toBe(false);

    expect(
      evaluateCondition({ field: 'amount', operator: 'less_than', value: 100 }, { amount: 150 })
        .matched
    ).toBe(false);

    expect(
      evaluateCondition({ field: 'status', operator: 'not_equal_to', value: 'paid' }, { status: 'paid' })
        .matched
    ).toBe(false);
  });

  // 4. A branch follows the correct execution path.
  it('4. routes branch step along true or false execution path', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'cond',
      steps: [
        {
          id: 'cond',
          name: 'Check > 500',
          type: 'condition',
          config: { field: 'amount', operator: 'greater_than', value: 500 },
          nextStepId: 'branch',
        },
        {
          id: 'branch',
          name: 'VIP Branch',
          type: 'branch',
          config: { conditionStepId: 'cond' },
          trueStepId: 'vip_task',
          falseStepId: 'std_task',
        },
        {
          id: 'vip_task',
          name: 'VIP Task',
          type: 'task',
          config: { taskName: 'vip_handling' },
          nextStepId: null,
        },
        {
          id: 'std_task',
          name: 'Standard Task',
          type: 'task',
          config: { taskName: 'standard_handling' },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Branch Test', triggerType: 'new_order', status: 'ACTIVE', definition: def },
    });

    // True path
    const runTrue = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'PENDING',
        currentStepId: 'cond',
        triggerPayload: { amount: 900 },
        executionContext: { amount: 900 },
      },
    });
    await queue.enqueueStep({ runId: runTrue.id, stepId: 'cond' });
    await drainQueue(engine, queue);

    const resTrue = await mockPrisma.workflowRun.findUnique({
      where: { id: runTrue.id },
      include: { stepExecutions: true },
    });
    expect(resTrue.stepExecutions.map((s: any) => s.stepId)).toEqual(['cond', 'branch', 'vip_task']);

    // False path
    const runFalse = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'PENDING',
        currentStepId: 'cond',
        triggerPayload: { amount: 100 },
        executionContext: { amount: 100 },
      },
    });
    await queue.enqueueStep({ runId: runFalse.id, stepId: 'cond' });
    await drainQueue(engine, queue);

    const resFalse = await mockPrisma.workflowRun.findUnique({
      where: { id: runFalse.id },
      include: { stepExecutions: true },
    });
    expect(resFalse.stepExecutions.map((s: any) => s.stepId)).toEqual(['cond', 'branch', 'std_task']);
  });

  // 5. A wait step schedules execution for the correct time.
  it('5. schedules wait step as a non-blocking delayed job with persisted nextRunAt', async () => {
    const now = new Date('2026-11-26T10:00:00.000Z');
    const schedule = calculateWaitSchedule({ duration: 1, unit: 'days' }, now);
    expect(schedule.delayMs).toBe(86_400_000);
    expect(schedule.nextRunAt.toISOString()).toBe('2026-11-27T10:00:00.000Z');

    const def: WorkflowDefinition = {
      startStepId: 'wait_1',
      steps: [
        {
          id: 'wait_1',
          name: 'Wait 1 Day',
          type: 'wait',
          config: { duration: 1, unit: 'days' },
          nextStepId: 'msg_1',
        },
        {
          id: 'msg_1',
          name: 'Follow-up',
          type: 'message',
          config: { recipient: 'u@test.com', subject: 'Hi', content: 'Follow up' },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Wait Test', triggerType: 'manual', status: 'ACTIVE', definition: def },
    });
    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'PENDING',
        currentStepId: 'wait_1',
        triggerPayload: {},
        executionContext: {},
      },
    });

    await engine.processStep(run.id, 'wait_1', false);

    const waitingRun = await mockPrisma.workflowRun.findUnique({ where: { id: run.id } });
    expect(waitingRun.status).toBe('WAITING');
    expect(waitingRun.nextRunAt).toBeInstanceOf(Date);
    expect(queue.delayedJobs).toHaveLength(1);
    expect(queue.delayedJobs[0].delayMs).toBe(86_400_000);
    expect(queue.delayedJobs[0].payload).toEqual({
      runId: run.id,
      stepId: 'wait_1',
      resumedFromWait: true,
    });
  });

  // 6. Multiple workflow runs execute concurrently.
  it('6. executes multiple workflow runs concurrently without cross-contamination', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'msg',
      steps: [
        {
          id: 'msg',
          name: 'Send Order Email',
          type: 'message',
          config: {
            recipient: '{{email}}',
            subject: 'Order {{orderId}}',
            content: 'Total {{amount}}',
          },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Concurrent Test', triggerType: 'new_order', status: 'ACTIVE', definition: def },
    });

    const runs = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        mockPrisma.workflowRun.create({
          data: {
            workflowId: wf.id,
            status: 'PENDING',
            currentStepId: 'msg',
            triggerPayload: { orderId: `ORD-${i}`, email: `user${i}@test.com`, amount: i * 100 },
            executionContext: { orderId: `ORD-${i}`, email: `user${i}@test.com`, amount: i * 100 },
          },
        })
      )
    );

    await Promise.all(runs.map((r) => engine.processStep(r.id, 'msg')));

    for (let i = 0; i < runs.length; i++) {
      const finished = await mockPrisma.workflowRun.findUnique({
        where: { id: runs[i].id },
        include: { messages: true },
      });
      expect(finished.status).toBe('COMPLETED');
      expect(finished.messages).toHaveLength(1);
      expect(finished.messages[0].recipient).toBe(`user${i + 1}@test.com`);
    }
  });

  // 7. A completed step is not executed again after restart.
  it('7. does not re-execute an already completed step after restart', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'step_1',
      steps: [
        {
          id: 'step_1',
          name: 'Send Message',
          type: 'message',
          config: { recipient: 'a@test.com', subject: 'Once', content: 'Hello' },
          nextStepId: 'step_2',
        },
        {
          id: 'step_2',
          name: 'Final Task',
          type: 'task',
          config: { taskName: 'finalize' },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Restart Test', triggerType: 'manual', status: 'ACTIVE', definition: def },
    });

    // Simulate crash: step_1 COMPLETED in DB, but WorkflowRun still points to step_1 in RUNNING state
    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'RUNNING',
        currentStepId: 'step_1',
        triggerPayload: {},
        executionContext: {},
      },
    });
    await mockPrisma.stepExecution.create({
      data: {
        runId: run.id,
        stepId: 'step_1',
        stepType: 'message',
        status: 'COMPLETED',
        idempotencyKey: `${run.id}:step_1`,
        attempts: 1,
        output: { already: true },
      },
    });

    const summary = await recovery.recoverIncompleteRuns();
    expect(summary.resumedPendingOrRunning).toBe(1);

    await drainQueue(engine, queue);

    const finalRun = await mockPrisma.workflowRun.findUnique({
      where: { id: run.id },
      include: { stepExecutions: true, messages: true },
    });
    expect(finalRun.status).toBe('COMPLETED');
    // step_1 was not re-executed, so no new message was created; step_2 ran and completed
    expect(finalRun.messages).toHaveLength(0);
    expect(finalRun.stepExecutions.find((s: any) => s.stepId === 'step_1').attempts).toBe(1);
    expect(finalRun.stepExecutions.find((s: any) => s.stepId === 'step_2').status).toBe('COMPLETED');
  });

  // 8. A waiting workflow resumes after restart.
  it('8. resumes a waiting workflow after restart using persisted nextRunAt', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'wait_step',
      steps: [
        {
          id: 'wait_step',
          name: 'Wait',
          type: 'wait',
          config: { duration: 10, unit: 'seconds' },
          nextStepId: 'task_after',
        },
        {
          id: 'task_after',
          name: 'After Wait',
          type: 'task',
          config: { taskName: 'post_wait' },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Wait Recovery', triggerType: 'manual', status: 'ACTIVE', definition: def },
    });

    const pastDue = new Date(Date.now() - 5000);
    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'WAITING',
        currentStepId: 'wait_step',
        nextRunAt: pastDue,
        triggerPayload: {},
        executionContext: {},
      },
    });
    await mockPrisma.stepExecution.create({
      data: {
        runId: run.id,
        stepId: 'wait_step',
        stepType: 'wait',
        status: 'WAITING',
        idempotencyKey: `${run.id}:wait_step`,
        attempts: 1,
      },
    });

    const summary = await recovery.recoverIncompleteRuns();
    expect(summary.resumedWaitingDue).toBe(1);

    await drainQueue(engine, queue);

    const finalRun = await mockPrisma.workflowRun.findUnique({
      where: { id: run.id },
      include: { stepExecutions: true },
    });
    expect(finalRun.status).toBe('COMPLETED');
    expect(finalRun.stepExecutions.find((s: any) => s.stepId === 'wait_step').status).toBe('COMPLETED');
    expect(finalRun.stepExecutions.find((s: any) => s.stepId === 'task_after').status).toBe('COMPLETED');
  });

  // 9. A message is not duplicated during retries.
  it('9. prevents duplicate messages during retries or crash-after-send', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'msg_step',
      steps: [
        {
          id: 'msg_step',
          name: 'Send Email',
          type: 'message',
          config: { recipient: 'vip@test.com', subject: 'VIP', content: 'Welcome' },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Idempotency Test', triggerType: 'manual', status: 'ACTIVE', definition: def },
    });

    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'RUNNING',
        currentStepId: 'msg_step',
        triggerPayload: {},
        executionContext: {},
      },
    });

    // Simulate: message was already sent & committed, then crash happened before StepExecution completed
    await mockPrisma.message.create({
      data: {
        runId: run.id,
        stepId: 'msg_step',
        idempotencyKey: `${run.id}:msg_step`,
        recipient: 'vip@test.com',
        subject: 'VIP',
        content: 'Welcome',
        status: 'SENT',
        sentAt: new Date(),
      },
    });
    await mockPrisma.stepExecution.create({
      data: {
        runId: run.id,
        stepId: 'msg_step',
        stepType: 'message',
        status: 'PENDING',
        idempotencyKey: `${run.id}:msg_step`,
        attempts: 1,
      },
    });

    // Retry / recovery executes msg_step
    await engine.processStep(run.id, 'msg_step');

    const finalRun = await mockPrisma.workflowRun.findUnique({
      where: { id: run.id },
      include: { messages: true, stepExecutions: true },
    });

    expect(finalRun.status).toBe('COMPLETED');
    expect(finalRun.messages).toHaveLength(1);
    expect(finalRun.stepExecutions[0].output.alreadySent).toBe(true);
  });

  // 10. Two workers cannot execute the same step concurrently.
  it('10. prevents two workers from executing the same step concurrently', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'task_1',
      steps: [
        {
          id: 'task_1',
          name: 'Single Claim Task',
          type: 'task',
          config: { taskName: 'charge_card' },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Concurrency Lock Test', triggerType: 'manual', status: 'ACTIVE', definition: def },
    });

    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'PENDING',
        currentStepId: 'task_1',
        triggerPayload: {},
        executionContext: {},
      },
    });

    const [res1, res2] = await Promise.all([
      engine.processStep(run.id, 'task_1'),
      engine.processStep(run.id, 'task_1'),
    ]);

    const actions = [res1.action, res2.action].sort();
    expect(actions).toEqual(['COMPLETED_RUN', 'SKIPPED']);
  });

  // 11. Invalid workflow definitions are rejected.
  it('11. rejects invalid workflow definitions (unknown step types, broken links, cycles)', () => {
    const unknownType = validateWorkflowDefinitionGraph({
      startStepId: 's1',
      steps: [{ id: 's1', name: 'Bad', type: 'unknown_node', config: {} }],
    });
    expect(unknownType.valid).toBe(false);

    const brokenLink = validateWorkflowDefinitionGraph({
      startStepId: 's1',
      steps: [
        {
          id: 's1',
          name: 'Task',
          type: 'task',
          config: { taskName: 't' },
          nextStepId: 'non_existent',
        },
      ],
    });
    expect(brokenLink.valid).toBe(false);

    const cycle = validateWorkflowDefinitionGraph({
      startStepId: 's1',
      steps: [
        { id: 's1', name: 'A', type: 'task', config: { taskName: 'a' }, nextStepId: 's2' },
        { id: 's2', name: 'B', type: 'task', config: { taskName: 'b' }, nextStepId: 's1' },
      ],
    });
    expect(cycle.valid).toBe(false);
  });

  // 12. Failed steps are handled correctly.
  it('12. records step failure and marks run FAILED after max retries', async () => {
    const def: WorkflowDefinition = {
      startStepId: 'failing_task',
      steps: [
        {
          id: 'failing_task',
          name: 'Failing Task',
          type: 'task',
          config: { taskName: 'broken_job', simulateFailure: true },
          nextStepId: null,
        },
      ],
    };

    const wf = await mockPrisma.workflow.create({
      data: { name: 'Failure Test', triggerType: 'manual', status: 'ACTIVE', definition: def },
    });

    const run = await mockPrisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: 'PENDING',
        currentStepId: 'failing_task',
        triggerPayload: {},
        executionContext: {},
      },
    });

    // Attempt 1, 2, 3 (STEP_MAX_RETRIES defaults to 3)
    await expect(engine.processStep(run.id, 'failing_task')).rejects.toThrow(
      'Simulated failure'
    );
    await expect(engine.processStep(run.id, 'failing_task')).rejects.toThrow(
      'Simulated failure'
    );
    await expect(engine.processStep(run.id, 'failing_task')).rejects.toThrow(
      'Simulated failure'
    );

    const failedRun = await mockPrisma.workflowRun.findUnique({
      where: { id: run.id },
      include: { stepExecutions: true },
    });

    expect(failedRun.status).toBe('FAILED');
    expect(failedRun.error).toContain('failed after 3 attempts');
    expect(failedRun.stepExecutions[0].status).toBe('FAILED');
    expect(failedRun.stepExecutions[0].attempts).toBe(3);
  });
});
