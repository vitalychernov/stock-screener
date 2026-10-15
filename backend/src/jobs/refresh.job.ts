import cron from 'node-cron';
import { config } from '../config';
import { getUniverse } from '../services/universe.service';
import { cache } from '../cache/store';
import type { Signal } from '../types';
import { fetchMacroState } from '../services/macro.service';
import { fetchFundamentals } from '../services/fundamentals.service';
import { fetchPriceData } from '../services/price.service';
import { generateSignal } from '../services/signal.service';
import { runScreenerPipeline } from './screener.job';
import { notifyDailySummary, notifyRunSummary } from '../services/telegram.service';
import { checkExitSignal, computeAdvisory } from '../services/exit.service';
import { runAutoTrade, startAutoTradeJobs } from '../services/autotrade.service';
import { logFunnel, isFridayNY, sendWeeklySummary } from '../services/funnel.service';

// Finnhub free tier: 60 req/min
// 5 calls per ticker (profile, metrics, price-target, recommendation, earnings)
// 5000ms delay between tickers = 12 tickers/min × 5 calls = 60 req/min → safe
const BATCH_SIZE = 1;
const BATCH_DELAY_MS = 5000;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runRealRefresh(): Promise<void> {
  console.log('[refresh] Starting data refresh...');

  try {
    cache.macro = await fetchMacroState();
    console.log(`[refresh] Macro: riskOn=${cache.macro.riskOn}, VIX=${cache.macro.vix.toFixed(1)}`);
  } catch (err: any) {
    console.error('[refresh] Macro fetch failed:', err.message);
    if (!cache.macro) {
      cache.macro = {
        vix: 25,
        fedRate: 5.33,
        fedRateChange: 0,
        treasury10y: 4.5,
        treasury10yChange: 0,
        cpi: 310,
        spxPrice: 0,
        spxMa200: 0,
        spxAboveMa200: true,
        hygPrice: 0,
        hygMa50: 0,
        hygAboveMa50: true,
        riskOn: false,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  const macro = cache.macro!;
  const tickers = await getUniverse();
  const signals: Signal[] = [];

  cache.refreshTotal = tickers.length;
  cache.refreshProcessed = 0;

  for (let i = 0; i < tickers.length; i += BATCH_SIZE) {
    const batch = tickers.slice(i, i + BATCH_SIZE);

    await Promise.allSettled(
      batch.map(async (ticker) => {
        try {
          const fund = await fetchFundamentals(ticker);
          const price = await fetchPriceData(ticker, true, fund.sector);

          cache.fundamentals.set(ticker, fund);
          cache.prices.set(ticker, price);

          const signal = await generateSignal(fund, price, macro);
          signals.push(signal);
          cache.refreshProcessed += 1;
          cache.signals = [...signals].sort((a, b) => b.score.total - a.score.total);
        } catch (err: any) {
          cache.refreshProcessed += 1;
          console.warn(`[refresh] ${ticker} failed: ${err.message}`);
        }
      }),
    );

    if (i + BATCH_SIZE < tickers.length) {
      await delay(BATCH_DELAY_MS);
    }
  }

  console.log(`[refresh] Done. ${signals.length} signals generated.`);
}

export async function runRefresh(): Promise<void> {
  await runRealRefresh();
}

async function runRefreshThenScreener(notify: boolean, autoTrade = false): Promise<void> {
  if (cache.refreshing) {
    console.warn('[refresh] Already running, skipping duplicate call');
    return;
  }
  cache.refreshing = true;
  try {
    await runRealRefresh();
  } finally {
    cache.refreshing = false;
    cache.lastRefresh = new Date().toISOString();
  }
  // Screener runs independently — не держит watchlist spinner
  console.log('[refresh] Watchlist done — starting market screener automatically');
  try {
    await runScreenerPipeline();
  } catch (err: any) {
    console.error('[screener] Auto-run error:', err);
  }

  if (autoTrade) {
    const entry = await logFunnel();
    await runAutoTrade();
    if (entry && config.autoTrade === 'paper') {
      await notifyRunSummary(entry);
      if (isFridayNY()) await sendWeeklySummary();
    }
  }

  if (notify && config.autoTrade !== 'paper') {
    const watchlistSignals = cache.signals;
    const screenerSignals  = cache.screener.signals;
    const macro            = cache.macro!;

    const positionsWithStatus = cache.positions.map((pos) => {
      const price = cache.prices.get(pos.ticker);
      if (!price) return { ...pos, currentPrice: null, pnlPct: null, exitSignal: null, advisory: null };
      const exitSignal = checkExitSignal(pos, price, macro);
      const advisory   = computeAdvisory(pos, price.price);
      const pnlPct     = parseFloat((((price.price - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2));
      return { ...pos, currentPrice: price.price, pnlPct, exitSignal, advisory };
    });

    notifyDailySummary(watchlistSignals, screenerSignals, positionsWithStatus, macro.riskOn, macro.vix)
      .catch((err) => console.warn('[telegram] Summary error:', err.message));
  }
}

export async function runRefreshThenScreenerManual(): Promise<void> {
  return runRefreshThenScreener(false);
}

export function startRefreshJob(): void {
  console.log(`[refresh] Cron scheduled: ${config.refreshCron}`);
  cron.schedule(config.refreshCron, () => runRefreshThenScreener(true, true).catch((err) => console.error('[refresh] Run error:', err)));

  // Morning refresh at 9:45 AM EST — no Telegram notification
  console.log(`[refresh] Morning cron scheduled: ${config.refreshCronMorning}`);
  cron.schedule(config.refreshCronMorning, () => runRefreshThenScreener(false).catch((err) => console.error('[refresh] Morning run error:', err)));

  startAutoTradeJobs();

  // Start immediately on boot without Telegram notification
  runRefreshThenScreener(false).catch((err) => console.error('[refresh] Run error:', err));
}
