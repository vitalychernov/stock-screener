import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';
import { checkExitSignal } from '../services/exit.service';
import { OpenPosition } from '../types/positions';
import { loadPositionsFromFile, savePositionsToFile } from '../data/positions-file';

// Load persisted positions into cache on startup
cache.positions = loadPositionsFromFile();
console.log(`[positions] Loaded ${cache.positions.length} positions from file`);

export const positionsRouter = Router();

// GET /positions — list open positions with exit signals if any
positionsRouter.get('/', (_req: Request, res: Response) => {
  if (!cache.macro) {
    res.status(503).json({ error: 'Macro data not loaded yet' });
    return;
  }

  const result = cache.positions.map((pos) => {
    const price = cache.prices.get(pos.ticker);
    const exitSignal = price ? checkExitSignal(pos, price, cache.macro!) : null;
    const currentPrice = price?.price ?? null;
    const pnlPct = currentPrice
      ? parseFloat((((currentPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2))
      : null;

    return { ...pos, currentPrice, pnlPct, exitSignal };
  });

  res.json({ count: result.length, positions: result });
});

// POST /positions — add a position
positionsRouter.post('/', (req: Request, res: Response) => {
  const { ticker, entryPrice, entryDate, stopLoss, takeProfit, shares } = req.body as OpenPosition;

  if (!ticker || !entryPrice) {
    res.status(400).json({ error: 'ticker and entryPrice are required' });
    return;
  }

  const existing = cache.positions.findIndex((p) => p.ticker === ticker);
  const position: OpenPosition = {
    ticker: ticker.toUpperCase(),
    entryPrice: Number(entryPrice),
    entryDate: entryDate ?? new Date().toISOString(),
    stopLoss: Number(stopLoss ?? 0),
    takeProfit: Number(takeProfit ?? 0),
    shares: Number(shares ?? 0),
  };

  if (existing >= 0) {
    cache.positions[existing] = position;
  } else {
    cache.positions.push(position);
  }

  savePositionsToFile(cache.positions);
  res.json({ ok: true, position });
});

// DELETE /positions/:ticker — remove a position
positionsRouter.delete('/:ticker', (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const before = cache.positions.length;
  cache.positions = cache.positions.filter((p) => p.ticker !== ticker);

  if (cache.positions.length === before) {
    res.status(404).json({ error: `Position not found: ${ticker}` });
    return;
  }

  savePositionsToFile(cache.positions);
  res.json({ ok: true, message: `Position ${ticker} removed` });
});
