import { Queue, JobsOptions } from 'bullmq';
import { getRedisConnection } from '../config/redis';
import { StepJobPayload } from '../types/workflow';
import { env } from '../config/env';

export const WORKFLOW_STEP_QUEUE_NAME = 'workflow-steps';

export interface StepQueueAdapter {
  enqueueStep(payload: StepJobPayload, options?: JobsOptions): Promise<void>;
  enqueueDelayedStep(payload: StepJobPayload, delayMs: number): Promise<void>;
  close(): Promise<void>;
}

export class BullMQQueueService implements StepQueueAdapter {
  private queue: Queue<StepJobPayload> | null = null;

  private getQueue(): Queue<StepJobPayload> {
    if (!this.queue) {
      this.queue = new Queue<StepJobPayload>(WORKFLOW_STEP_QUEUE_NAME, {
        connection: getRedisConnection(),
        defaultJobOptions: {
          attempts: env.STEP_MAX_RETRIES,
          backoff: {
            type: 'exponential',
            delay: 1000,
          },
          removeOnComplete: {
            count: 500,
          },
          removeOnFail: {
            count: 500,
          },
        },
      });
    }
    return this.queue;
  }

  async enqueueStep(payload: StepJobPayload, options?: JobsOptions): Promise<void> {
    const queue = this.getQueue();
    const jobId = payload.resumedFromWait
      ? `${payload.runId}__${payload.stepId}__resume`
      : `${payload.runId}__${payload.stepId}`;

    await queue.add('execute-step', payload, {
      jobId,
      ...options,
    });
  }

  async enqueueDelayedStep(payload: StepJobPayload, delayMs: number): Promise<void> {
    await this.enqueueStep(
      { ...payload, resumedFromWait: true },
      { delay: Math.max(0, delayMs) }
    );
  }

  async close(): Promise<void> {
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
  }
}

export const queueService = new BullMQQueueService();
