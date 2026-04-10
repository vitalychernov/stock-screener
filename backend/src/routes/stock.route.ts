import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';

export const stockRouter = Router();

stockRouter.get('/:ticker', (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();

  const fundamental = cache.fundamentals.get(ticker);
  const price = cache.prices.get(ticker);
  const signal = cache.signals.find((s) => s.ticker === ticker);

  if (!fundamental && !price) {
    res.status(404).json({ error: `No data for ticker: ${ticker}` });
    return;
  }

  res.json({ fundamental, price, signal });
});
