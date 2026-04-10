import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';

export const macroRouter = Router();

macroRouter.get('/status', (_req: Request, res: Response) => {
  if (!cache.macro) {
    res.status(503).json({ error: 'Macro data not yet loaded' });
    return;
  }
  res.json(cache.macro);
});
