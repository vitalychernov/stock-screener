import { cache } from '../cache/store';
import { config } from '../config';
import { Signal, FunnelEntry, SetupStats } from '../types';
import { loadFunnelFromDb, saveFunnelEntryToDb } from '../data/funnel-db';
import { loadFunnelFromFile, saveFunnelEntryToFile } from '../data/funnel-file';
import { paperPortfolio } from './autotrade.service';
import { notifyWeeklySummary } from './telegram.service';

const useDb = !!process.env.DATABASE_URL;
const TZ = 'America/New_York';
const SETUPS = ['BREAKOUT', 'PULLBACK', 'RECOVERY'] as const;

const r2 = (n?: number) => (n == null ? null : parseFloat(n.toFixed(2)));

const nyDate = (d: Date = new Date()) => d.toLocaleDateString('en-CA', { timeZone: TZ });

export async function loadFunnel(): Promise<FunnelEntry[]> {
  return useDb ? loadFunnelFromDb() : loadFunnelFromFile();
}

function emptySetups(): Record<typeof SETUPS[number], SetupStats> {
  const out = {} as Record<typeof SETUPS[number], SetupStats>;
  for (const k of SETUPS) out[k] = { matched: 0, buy: 0, rr: 0, score: 0, earnings: 0, screen: 0 };
  return out;
}

// A BUY counts under its entry type; any other matched pattern counts under the reason it was stopped
function countSetups(signals: Signal[]) {
  const out = emptySetups();
  for (const s of signals) {
    if (s.signal === 'BUY' && s.entryType) {
      out[s.entryType].matched += 1;
      out[s.entryType].buy += 1;
    } else if (s.setup && s.blockedBy) {
      out[s.setup].matched += 1;
      out[s.setup][s.blockedBy] += 1;
    }
  }
  return out;
}

// One row per trading day (evening run): how many names survive each stage and what blocks the strong ones
export async function logFunnel(): Promise<FunnelEntry | null> {
  const macro = cache.macro;
  if (!macro) return null;

  const byTicker = new Map<string, Signal>();
  for (const s of [...cache.signals, ...cache.screener.signals]) {
    if (!byTicker.has(s.ticker)) byTicker.set(s.ticker, s);
  }
  const signals = [...byTicker.values()];

  const strong = signals.filter((s) => s.signal !== 'SKIP' && s.score.total >= config.buyScoreMin);
  const entry: FunnelEntry = {
    date:       nyDate(),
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
    setups:     countSetups(signals),
    strongList: signals.filter((s) => s.signal !== 'SKIP' && s.score.total >= config.recoveryScoreMin).map((s) => ({
      ticker:    s.ticker,
      signal:    s.signal,
      setup:     s.setup,
      blockedBy: s.blockedBy,
      score:     s.score.total,
      scoreParts: { fundamentals: s.score.fundamentals, valuation: s.score.valuation, momentum: s.score.momentum, macro: s.score.macro },
      adx:       r2(cache.prices.get(s.ticker)?.adx),
      high63d:   cache.prices.get(s.ticker)?.high63d ?? null,
      high52w:   cache.prices.get(s.ticker)?.high52w ?? null,
      atr:       s.atr,
      rsVsSpx:   r2(cache.prices.get(s.ticker)?.rsVsSpx),
      rsVsSector: r2(cache.prices.get(s.ticker)?.rsVsSector),
      rr:       parseFloat(s.riskRewardRatio.toFixed(2)),
      price:     s.price,
      stop:      s.stopLoss,
      target:    s.takeProfit,
      waitFor:   s.waitFor,
    })),
  };

  try {
    if (useDb) await saveFunnelEntryToDb(entry);
    else saveFunnelEntryToFile(entry);
    console.log(`[funnel] ${entry.date}: analyzed ${entry.analyzed}, strong ${entry.strong} (rr<2: ${entry.strongRrBelow2}), BUY ${entry.buy}`);
  } catch (err: any) {
    console.error('[funnel] Save failed:', err.message);
  }
  return entry;
}

export const isFridayNY = () => new Date().toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' }) === 'Fri';

// Last 7 calendar days: BUY signals, open auto positions, paper account
export async function sendWeeklySummary(): Promise<void> {
  const to   = nyDate();
  const from = nyDate(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));

  const entries = (await loadFunnel()).filter((e) => e.date >= from && e.date <= to);
  await notifyWeeklySummary({
    from,
    to,
    buys:      [...new Set(entries.flatMap((e) => e.buys))],
    open:      cache.positions.filter((p) => p.source === 'auto').map((p) => p.ticker),
    portfolio: paperPortfolio(),
  });
}
