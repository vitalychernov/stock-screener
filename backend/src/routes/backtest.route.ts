import { Router, Request, Response } from 'express';
import { runBacktest } from '../services/backtest.service';

export const backtestRouter = Router();

backtestRouter.post('/', async (req: Request, res: Response) => {
  const { tickers, period = '2y', macroFilter = true } = req.body as {
    tickers: string[];
    period?: '1y' | '2y';
    macroFilter?: boolean;
  };

  if (!Array.isArray(tickers) || tickers.length === 0) {
    res.status(400).json({ error: 'tickers[] required' });
    return;
  }
  if (tickers.length > 60) {
    res.status(400).json({ error: 'Max 60 tickers per backtest run' });
    return;
  }

  try {
    const result = await runBacktest({ tickers, period, macroFilter });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
