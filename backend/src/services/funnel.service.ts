import { cache } from '../cache/store';
import { config } from '../config';
import { Signal, FunnelEntry } from '../types';
import { loadFunnelFromDb, saveFunnelEntryToDb } from '../data/funnel-db';
import { loadFunnelFromFile, saveFunnelEntryToFile } from '../data/funnel-file';

const useDb = !!process.env.DATABASE_URL;

export async function loadFunnel(): Promise<FunnelEntry[]> {
  return useDb ? loadFunnelFromDb() : loadFunnelFromFile();
}

// One row per trading day (evening run): how many names survive each stage and what blocks the strong ones
export async function logFunnel(): Promise<void> {
  const macro = cache.macro;
  if (!macro) return;

  const byTicker = new Map<string, Signal>();
  for (const s of [...cache.signals, ...cache.screener.signals]) {
    if (!byTicker.has(s.ticker)) byTicker.set(s.ticker, s);
  }
  const signals = [...byTicker.values()];

  const strong = signals.filter((s) => s.signal !== 'SKIP' && s.score.total >= config.buyScoreMin);
  const entry: FunnelEntry = {
    date:       new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }),
    vix:        parseFloat(macro.vix.toFixed(1)),
    riskOn:     macro.riskOn,
    universe:   cache.screener.totalAvailable,
    candidates: cache.screener.tickers.length,
    analyzed:   signals.length,
    buy:        signals.filter((s) => s.signal === 'BUY').length,
    hold:       signals.filter((s) => s.signal === 'HOLD').length,
    skip:       signals.filter((s) => s.signal === 'SKIP').length,
    strong:     strong.length,
    strongRrBelow2: strong.filter((s) => s.riskRewardRatio < 2).length,
    buys:       signals.filter((s) => s.signal === 'BUY').map((s) => s.ticker),
    nearMisses: strong
      .filter((s) => s.signal === 'HOLD')
      .sort((a, b) => b.score.total - a.score.total)
      .slice(0, 15)
      .map((s) => ({
        ticker:  s.ticker,
        sector:  s.sector,
        score:   s.score.total,
        rr:      parseFloat(s.riskRewardRatio.toFixed(2)),
        waitFor: s.waitFor,
      })),
  };

  try {
    if (useDb) await saveFunnelEntryToDb(entry);
    else saveFunnelEntryToFile(entry);
    console.log(`[funnel] ${entry.date}: analyzed ${entry.analyzed}, strong ${entry.strong} (rr<2: ${entry.strongRrBelow2}), BUY ${entry.buy}`);
  } catch (err: any) {
    console.error('[funnel] Save failed:', err.message);
  }
}
