import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';
import { SignalType } from '../types';

export const signalsRouter = Router();

signalsRouter.get('/', (req: Request, res: Response) => {
  const { signal, sector, minScore, maxScore } = req.query;

  let results = [...cache.signals];

  if (signal) {
    const filter = (signal as string).toUpperCase() as SignalType;
    results = results.filter((s) => s.signal === filter);
  }

  if (sector) {
    const sectorFilter = (sector as string).toLowerCase();
    results = results.filter((s) => s.sector.toLowerCase().includes(sectorFilter));
  }

  if (minScore) {
    results = results.filter((s) => s.score.total >= Number(minScore));
  }

  if (maxScore) {
    results = results.filter((s) => s.score.total <= Number(maxScore));
  }

  res.json({
    count: results.length,
    lastRefresh: cache.lastRefresh,
    refreshing: cache.refreshing,
    refreshTotal: cache.refreshTotal,
    refreshProcessed: cache.refreshProcessed,
    signals: results,
  });
});
