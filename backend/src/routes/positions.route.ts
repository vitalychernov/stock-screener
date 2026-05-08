import { Router, Request, Response } from 'express';
import { cache } from '../cache/store';
import { checkExitSignal, computeAdvisory } from '../services/exit.service';
import { OpenPosition, ClosedTrade } from '../types/positions';
import { loadPositionsFromDb, savePositionsToDb } from '../data/positions-db';
import { loadPositionsFromFile, savePositionsToFile } from '../data/positions-file';
import { loadTradesFromDb, saveTradesToDb } from '../data/trades-db';
import { loadTradesFromFile, saveTradesToFile } from '../data/trades-file';

const useDb = !!process.env.DATABASE_URL;

async function loadPositions() {
  return useDb ? loadPositionsFromDb() : Promise.resolve(loadPositionsFromFile());
}
async function savePositions(positions: OpenPosition[]) {
  return useDb ? savePositionsToDb(positions) : Promise.resolve(savePositionsToFile(positions));
}
async function loadTrades() {
  return useDb ? loadTradesFromDb() : Promise.resolve(loadTradesFromFile());
}
async function saveTrades(trades: ClosedTrade[]) {
  return useDb ? saveTradesToDb(trades) : Promise.resolve(saveTradesToFile(trades));
}

// Load persisted data into cache on startup
loadPositions().then(positions => {
  cache.positions = positions;
  console.log(`[positions] Loaded ${positions.length} positions from ${useDb ? 'DB' : 'file'}`);
}).catch(err => {
  console.error('[positions] Failed to load positions:', err.message);
});

loadTrades().then(trades => {
  cache.trades = trades;
  console.log(`[trades] Loaded ${trades.length} closed trades from ${useDb ? 'DB' : 'file'}`);
}).catch(err => {
  console.error('[trades] Failed to load trades:', err.message);
});

export const positionsRouter = Router();

// GET /positions — list open positions with exit signals and trailing advisory
positionsRouter.get('/', (_req: Request, res: Response) => {
  if (!cache.macro) {
    res.status(503).json({ error: 'Macro data not loaded yet' });
    return;
  }

  const result = cache.positions.map((pos) => {
    const price      = cache.prices.get(pos.ticker);
    const exitSignal = price ? checkExitSignal(pos, price, cache.macro!) : null;
    const currentPrice = price?.price ?? null;
    const pnlPct = currentPrice
      ? parseFloat((((currentPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2))
      : null;

    const advisory = currentPrice ? computeAdvisory(pos, currentPrice) : null;

    return { ...pos, currentPrice, pnlPct, exitSignal, advisory };
  });

  res.json({ count: result.length, positions: result });
});

// GET /positions/history — list closed trades
positionsRouter.get('/history', (_req: Request, res: Response) => {
  res.json({ count: cache.trades.length, trades: cache.trades });
});

// POST /positions — add a new position
positionsRouter.post('/', async (req: Request, res: Response) => {
  const body = req.body as Partial<OpenPosition>;
  const { ticker, entryPrice, entryDate, stopLoss, takeProfit, takeProfit2, shares, entryAtr } = body;

  if (!ticker || !entryPrice) {
    res.status(400).json({ error: 'ticker and entryPrice are required' });
    return;
  }

  const sl = Number(stopLoss ?? 0);
  const sh = Number(shares ?? 0);

  const position: OpenPosition = {
    ticker:          ticker.toUpperCase(),
    entryPrice:      Number(entryPrice),
    entryDate:       entryDate ?? new Date().toISOString(),
    stopLoss:        sl,
    originalStop:    sl,
    takeProfit:      Number(takeProfit ?? 0),
    takeProfit2:     takeProfit2 ? Number(takeProfit2) : undefined,
    shares:          sh,
    sharesRemaining: sh,
    entryAtr:        Number(entryAtr ?? 0),
    partialExits:    [],
  };

  const existing = cache.positions.findIndex((p) => p.ticker === position.ticker);
  if (existing >= 0) {
    cache.positions[existing] = position;
  } else {
    cache.positions.push(position);
  }

  await savePositions(cache.positions);
  res.json({ ok: true, position });
});

// PATCH /positions/:ticker — update stop loss and/or shares
positionsRouter.patch('/:ticker', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const { stopLoss, shares, entryPrice } = req.body as { stopLoss?: number; shares?: number; entryPrice?: number };

  const pos = cache.positions.find((p) => p.ticker === ticker);
  if (!pos) {
    res.status(404).json({ error: `Position not found: ${ticker}` });
    return;
  }

  if (stopLoss != null && !isNaN(Number(stopLoss))) {
    pos.stopLoss = parseFloat(Number(stopLoss).toFixed(2));
  }
  if (shares != null && !isNaN(Number(shares)) && Number(shares) > 0) {
    pos.sharesRemaining = parseFloat(Number(shares).toFixed(0));
  }
  if (entryPrice != null && !isNaN(Number(entryPrice)) && Number(entryPrice) > 0) {
    pos.entryPrice = parseFloat(Number(entryPrice).toFixed(4));
  }

  await savePositions(cache.positions);
  res.json({ ok: true });
});

// PATCH /positions/:ticker/stop — update trailing stop (legacy route kept)
positionsRouter.patch('/:ticker/stop', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const { stopLoss } = req.body as { stopLoss: number };

  if (!stopLoss || isNaN(Number(stopLoss))) {
    res.status(400).json({ error: 'stopLoss is required' });
    return;
  }

  const pos = cache.positions.find((p) => p.ticker === ticker);
  if (!pos) {
    res.status(404).json({ error: `Position not found: ${ticker}` });
    return;
  }

  pos.stopLoss = parseFloat(Number(stopLoss).toFixed(2));
  await savePositions(cache.positions);
  res.json({ ok: true, stopLoss: pos.stopLoss });
});

// POST /positions/:ticker/sell — close position and record in trade history
positionsRouter.post('/:ticker/sell', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const { price, notes } = req.body as { price: number; notes?: string };

  if (!price || isNaN(Number(price))) {
    res.status(400).json({ error: 'price is required' });
    return;
  }

  const pos = cache.positions.find((p) => p.ticker === ticker);
  if (!pos) {
    res.status(404).json({ error: `Position not found: ${ticker}` });
    return;
  }

  const exitPrice  = parseFloat(Number(price).toFixed(2));
  const shares     = pos.sharesRemaining;
  const pnlDollar  = parseFloat(((exitPrice - pos.entryPrice) * shares).toFixed(2));
  const pnlPct     = parseFloat((((exitPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2));

  const trade: ClosedTrade = {
    id:         `${ticker}_${Date.now()}`,
    ticker,
    entryDate:  pos.entryDate,
    exitDate:   new Date().toISOString(),
    entryPrice: pos.entryPrice,
    exitPrice,
    shares,
    pnlDollar,
    pnlPct,
    notes:      notes?.trim() || undefined,
  };

  cache.trades.unshift(trade);  // newest first
  cache.positions = cache.positions.filter((p) => p.ticker !== ticker);

  await Promise.all([savePositions(cache.positions), saveTrades(cache.trades)]);
  res.json({ ok: true, trade });
});

// POST /positions/:ticker/partial-exit — take 50% off (kept for data compatibility)
positionsRouter.post('/:ticker/partial-exit', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const { price } = req.body as { price: number };

  if (!price || isNaN(Number(price))) {
    res.status(400).json({ error: 'price is required' });
    return;
  }

  const pos = cache.positions.find((p) => p.ticker === ticker);
  if (!pos) {
    res.status(404).json({ error: `Position not found: ${ticker}` });
    return;
  }

  if (pos.sharesRemaining <= 1) {
    res.status(400).json({ error: 'Not enough shares remaining for partial exit' });
    return;
  }

  const exitShares = Math.floor(pos.sharesRemaining / 2);
  pos.partialExits.push({
    shares: exitShares,
    price:  parseFloat(Number(price).toFixed(2)),
    date:   new Date().toISOString(),
  });
  pos.sharesRemaining -= exitShares;

  if (pos.stopLoss < pos.entryPrice) {
    pos.stopLoss = parseFloat(pos.entryPrice.toFixed(2));
  }

  await savePositions(cache.positions);
  res.json({ ok: true, exitShares, sharesRemaining: pos.sharesRemaining, newStop: pos.stopLoss });
});

// DELETE /positions/:ticker — remove a position without recording history
positionsRouter.delete('/:ticker', async (req: Request, res: Response) => {
  const ticker = req.params.ticker.toUpperCase();
  const before = cache.positions.length;
  cache.positions = cache.positions.filter((p) => p.ticker !== ticker);

  if (cache.positions.length === before) {
    res.status(404).json({ error: `Position not found: ${ticker}` });
    return;
  }

  await savePositions(cache.positions);
  res.json({ ok: true, message: `Position ${ticker} removed` });
});
