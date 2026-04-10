import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';
import { runScreenerPipeline } from '../jobs/screener.job';

export const screenerRouter = Router();

// GET /screener/status — current screener state + results
screenerRouter.get('/status', (_req: Request, res: Response) => {
  res.json(cache.screener);
});

// POST /screener/run — kick off async screener (returns immediately)
screenerRouter.post('/run', (_req: Request, res: Response) => {
  if (cache.screener.status === 'running') {
    res.status(409).json({ error: 'Screener already running' });
    return;
  }

  // Fire and forget — client polls /screener/status
  runScreenerPipeline().catch((err) => {
    console.error('[screener] pipeline error:', err.message);
    cache.screener.status = 'error';
    cache.screener.error = err.message;
  });

  res.json({ ok: true, message: 'Screener started' });
});
