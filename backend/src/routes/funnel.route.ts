import { Router, Request, Response } from 'express';
import { loadFunnel } from '../services/funnel.service';

export const funnelRouter = Router();

// GET /funnel — daily screening funnel history (oldest first)
funnelRouter.get('/', async (_req: Request, res: Response) => {
  const entries = await loadFunnel();
  res.json({ count: entries.length, entries });
});
