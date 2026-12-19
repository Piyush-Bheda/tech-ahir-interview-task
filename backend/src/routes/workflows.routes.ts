import { Router, Request, Response, NextFunction } from 'express';
import { WorkflowStatus } from '@prisma/client';
import { workflowService } from '../services/workflow.service';
import { workflowRunService } from '../services/workflow-run.service';

const router = Router();

router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const workflows = await workflowService.listWorkflows();
    res.json({ data: workflows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workflow = await workflowService.getWorkflowById(String(req.params.id));
    res.json({ data: workflow });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workflow = await workflowService.createWorkflow(req.body);
    res.status(201).json({ data: workflow });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workflow = await workflowService.updateWorkflow(String(req.params.id), req.body);
    res.json({ data: workflow });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = req.body?.status as WorkflowStatus;
    const workflow = await workflowService.updateWorkflowStatus(String(req.params.id), status);
    res.json({ data: workflow });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await workflowService.deleteWorkflow(String(req.params.id));
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/trigger', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    const run = await workflowRunService.triggerWorkflow(String(req.params.id), payload, {
      allowInactiveForTest: false,
    });
    res.status(202).json({ data: run });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/test', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    const run = await workflowRunService.triggerWorkflow(String(req.params.id), payload, {
      allowInactiveForTest: true,
    });
    res.status(202).json({ data: run });
  } catch (err) {
    next(err);
  }
});

export default router;
