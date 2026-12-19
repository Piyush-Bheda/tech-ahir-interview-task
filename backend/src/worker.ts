import { Worker, Job } from 'bullmq';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { createRedisConnection, closeRedisConnection } from './config/redis';
import { WORKFLOW_STEP_QUEUE_NAME, queueService } from './services/queue.service';
import { workflowEngine } from './services/workflow-engine';
import { recoveryService } from './services/recovery.service';
import { StepJobPayload } from './types/workflow';

async function startWorker() {
  console.log('Starting Workflow Engine Worker...');

  // 1. Run startup recovery from PostgreSQL before/while processing jobs
  try {
    const recovery = await recoveryService.recoverIncompleteRuns();
    console.log('Startup recovery complete:', recovery);
  } catch (err) {
    console.error('Startup recovery failed:', err);
  }

  // 2. Start BullMQ Worker
  const workerConnection = createRedisConnection();
  const worker = new Worker<StepJobPayload>(
    WORKFLOW_STEP_QUEUE_NAME,
    async (job: Job<StepJobPayload>) => {
      const { runId, stepId, resumedFromWait } = job.data;
      console.log(
        `[Worker] Processing run=${runId} step=${stepId} resumedFromWait=${Boolean(resumedFromWait)} (jobId=${job.id})`
      );
      const result = await workflowEngine.processStep(
        runId,
        stepId,
        Boolean(resumedFromWait)
      );
      console.log(`[Worker] Result run=${runId} step=${stepId}:`, result);
      return result;
    },
    {
      connection: workerConnection,
      concurrency: env.WORKER_CONCURRENCY,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(
      `[Worker] Job failed (id=${job?.id}, run=${job?.data?.runId}, step=${job?.data?.stepId}):`,
      err.message
    );
  });

  worker.on('error', (err) => {
    console.error('[Worker] Redis/Worker error:', err);
  });

  // 3. Periodic recovery sweep for any orphaned/expired waiting runs
  const recoveryTimer = setInterval(async () => {
    try {
      const summary = await recoveryService.recoverIncompleteRuns();
      if (
        summary.resumedPendingOrRunning > 0 ||
        summary.resumedWaitingDue > 0
      ) {
        console.log('[Worker] Periodic recovery resumed runs:', summary);
      }
    } catch (err) {
      console.error('[Worker] Periodic recovery error:', err);
    }
  }, env.RECOVERY_INTERVAL_MS);

  async function shutdown(signal: string) {
    console.log(`Worker received ${signal}, shutting down gracefully...`);
    clearInterval(recoveryTimer);
    await worker.close();
    await workerConnection.quit();
    await queueService.close();
    await closeRedisConnection();
    await prisma.$disconnect();
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  console.error('Fatal worker startup error:', err);
  process.exit(1);
});
