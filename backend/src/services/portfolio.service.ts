import { cache } from '../cache/store';
import { Signal } from '../types';
import { OpenPosition, ClosedTrade } from '../types/positions';
import { loadPositionsFromDb, savePositionsToDb } from '../data/positions-db';
import { loadPositionsFromFile, savePositionsToFile } from '../data/positions-file';
import { loadTradesFromDb, saveTradesToDb } from '../data/trades-db';
import { loadTradesFromFile, saveTradesToFile } from '../data/trades-file';
import { loadPendingFromDb, savePendingToDb } from '../data/pending-db';
import { loadPendingFromFile, savePendingToFile } from '../data/pending-file';

const useDb = !!process.env.DATABASE_URL;

export async function loadPositions() {
  return useDb ? loadPositionsFromDb() : Promise.resolve(loadPositionsFromFile());
}
export async function savePositions(positions: OpenPosition[]) {
  return useDb ? savePositionsToDb(positions) : Promise.resolve(savePositionsToFile(positions));
}
export async function loadTrades() {
  return useDb ? loadTradesFromDb() : Promise.resolve(loadTradesFromFile());
}
export async function saveTrades(trades: ClosedTrade[]) {
  return useDb ? saveTradesToDb(trades) : Promise.resolve(saveTradesToFile(trades));
}

export async function loadPending() {
  return useDb ? loadPendingFromDb() : Promise.resolve(loadPendingFromFile());
}
export async function savePending(signals: Signal[]) {
  return useDb ? savePendingToDb(signals) : Promise.resolve(savePendingToFile(signals));
}

export const storageName = useDb ? 'DB' : 'file';

export async function openPosition(position: OpenPosition): Promise<void> {
  const existing = cache.positions.findIndex((p) => p.ticker === position.ticker);
  if (existing >= 0) {
    cache.positions[existing] = position;
  } else {
    cache.positions.push(position);
  }
  await savePositions(cache.positions);
}

export async function closePosition(ticker: string, price: number, notes?: string, earningsDate?: string): Promise<ClosedTrade | null> {
  const pos = cache.positions.find((p) => p.ticker === ticker);
  if (!pos) return null;

  const exitPrice = parseFloat(Number(price).toFixed(2));
  const shares    = pos.sharesRemaining;
  const pnlDollar = parseFloat(((exitPrice - pos.entryPrice) * shares).toFixed(2));
  const pnlPct    = parseFloat((((exitPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2));

  const entryDay = new Date(pos.entryDate).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const held     = cache.prices.get(ticker)?.priceHistory.filter((b) => b.date >= entryDay) ?? [];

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
    source:     pos.source,
    sector:     pos.sector,
    entryType:  pos.entryType,
    maxPrice:   held.length ? Math.max(...held.map((b) => b.high)) : undefined,
    minPrice:   held.length ? Math.min(...held.map((b) => b.low)) : undefined,
    earningsDate,
  };

  cache.trades.unshift(trade);  // newest first
  cache.positions = cache.positions.filter((p) => p.ticker !== ticker);

  await Promise.all([savePositions(cache.positions), saveTrades(cache.trades)]);
  return trade;
}
