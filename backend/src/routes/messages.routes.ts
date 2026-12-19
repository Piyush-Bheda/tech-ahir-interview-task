import { Router, Request, Response, NextFunction } from 'express';
import { messageService } from '../services/message.service';

const router = Router();

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit =
      typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 100;
    const messages = await messageService.listMessages(limit);
    res.json({ data: messages });
  } catch (err) {
    next(err);
  }
});

export default router;
