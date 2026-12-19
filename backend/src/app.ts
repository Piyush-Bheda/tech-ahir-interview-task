import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { env } from './config/env';
import workflowsRoutes from './routes/workflows.routes';
import runsRoutes from './routes/runs.routes';
import aiRoutes from './routes/ai.routes';
import messagesRoutes from './routes/messages.routes';
import { workflowRunService } from './services/workflow-run.service';
import { NotFoundError, ValidationError } from './services/workflow.service';
import { prisma } from './config/prisma';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'disconnected' });
    }
  });

  app.get('/api/dashboard/stats', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const stats = await workflowRunService.getDashboardStats();
      res.json({ data: stats });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/workflows', workflowsRoutes);
  app.use('/api/runs', runsRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/messages', messagesRoutes);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ValidationError) {
      res.status(400).json({
        error: err.message,
        details: err.details,
      });
      return;
    }

    if (err instanceof NotFoundError) {
      res.status(404).json({
        error: err.message,
      });
      return;
    }

    console.error('Unhandled API error:', err);
    res.status(500).json({
      error: 'Internal server error',
      message: env.NODE_ENV === 'development' ? err.message : undefined,
    });
  });

  return app;
}
