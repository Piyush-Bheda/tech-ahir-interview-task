import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { closeRedisConnection } from './config/redis';
import { queueService } from './services/queue.service';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`Workflow Engine API listening on http://localhost:${env.PORT}`);
});

async function shutdown(signal: string) {
  console.log(`API received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await queueService.close();
    await closeRedisConnection();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
