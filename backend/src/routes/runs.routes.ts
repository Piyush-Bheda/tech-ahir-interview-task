import { Router, Request, Response, NextFunction } from 'express';
import { RunStatus } from '@prisma/client';
import { workflowRunService } from '../services/workflow-run.service';

const router = Router();

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workflowId =
      typeof req.query.workflowId === 'string' ? req.query.workflowId : undefined;
    const status =
      typeof req.query.status === 'string'
        ? (req.query.status as RunStatus)
        : undefined;
    const limit =
      typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 100;

    const runs = await workflowRunService.listRuns({ workflowId, status, limit });
    res.json({ data: runs });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const run = await workflowRunService.getRunById(String(req.params.id));
    res.json({ data: run });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/steps', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const steps = await workflowRunService.getRunSteps(String(req.params.id));
    res.json({ data: steps });
  } catch (err) {
    next(err);
  }
});

export default router;
