import { Router, Request, Response } from 'express';
import { getLogs } from '../services/logs.service';

export const logsRouter = Router();

// GET /logs?limit=500 — recent server log lines (oldest first)
logsRouter.get('/', (req: Request, res: Response) => {
  const limit = Math.min(parseInt(String(req.query.limit ?? '500')) || 500, 2000);
  res.json({ lines: getLogs(limit) });
});
