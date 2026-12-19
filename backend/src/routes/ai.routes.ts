import { Router, Request, Response, NextFunction } from 'express';
import { aiWorkflowService } from '../services/ai-workflow.service';
import { ValidationError } from '../services/workflow.service';

const router = Router();

router.post('/generate-workflow', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
    if (!prompt.trim()) {
      throw new ValidationError('A non-empty "prompt" string is required');
    }

    const draft = await aiWorkflowService.generateFromPrompt(prompt);
    res.json({ data: draft });
  } catch (err) {
    next(err);
  }
});

export default router;
