import { Router } from 'express';
import { getUniverse, addTicker, removeTicker } from '../services/universe.service';
import { cache } from '../cache/store';

export const universeRouter = Router();

universeRouter.get('/', async (_req, res) => {
  const tickers = await getUniverse();
  res.json({ tickers });
});

universeRouter.post('/', async (req, res) => {
  const { ticker } = req.body;
  if (!ticker || typeof ticker !== 'string') {
    return res.status(400).json({ error: 'ticker required' });
  }
  await addTicker(ticker);
  res.json({ ok: true, ticker: ticker.toUpperCase().trim() });
});

universeRouter.delete('/:ticker', async (req, res) => {
  const ticker = req.params.ticker.toUpperCase();
  await removeTicker(ticker);
  cache.signals = cache.signals.filter(s => s.ticker !== ticker);
  res.json({ ok: true });
});
