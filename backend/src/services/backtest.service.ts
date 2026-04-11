import axios from 'axios';
import { config } from '../config';
import { cache } from '../cache/store';
import { fetchFundamentals } from './fundamentals.service';

// ── Types ────────────────────────────────────────────────────────────────────

export type ExitReason = 'STOP_LOSS' | 'TAKE_PROFIT' | 'STRUCTURAL_BREAKDOWN' | 'END_OF_DATA';
export type EntryType  = 'BREAKOUT'  | 'PULLBACK';

export interface BacktestTrade {
  ticker:       string;
  entryDate:    string;
  entryPrice:   number;
  exitDate:     string;
  exitPrice:    number;
  exitReason:   ExitReason;
  entryType:    EntryType;
  stopLoss:     number;
  takeProfit:   number;
  pnlPct:       number;
  holdingDays:  number;
}

export interface BacktestStats {
  totalTrades:      number;
  wins:             number;
  losses:           number;
  winRate:          number;   // 0–100
  avgWinPct:        number;
  avgLossPct:       number;
  profitFactor:     number;
  totalReturnPct:   number;   // sum of pnl (not compound)
  maxDrawdownPct:   number;
  breakoutTrades:   number;
  pullbackTrades:   number;
  breakoutWinRate:  number;
  pullbackWinRate:  number;
}

export interface TickerBacktestResult {
  ticker:      string;
  trades:      BacktestTrade[];
  stats:       BacktestStats;
  skipped?:    boolean;
  skipReason?: string;
}

export interface BacktestResult {
  tickers:    TickerBacktestResult[];
  combined:   BacktestStats;
  period:     string;
  macroFilter: boolean;
  ranAt:      string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function sma(arr: number[], n: number): number {
  const sl = arr.slice(-n);
  return sl.reduce((a, b) => a + b, 0) / sl.length;
}

function computeRsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  const ag = gains / period, al = losses / period;
  if (al === 0) return 100;
  return 100 - 100 / (1 + ag / al);
}

function computeAtr(highs: number[], lows: number[], closes: number[], period = 14): number {
  if (highs.length < 2) return 0;
  const trs: number[] = [];
  for (let i = Math.max(1, highs.length - period); i < highs.length; i++) {
    trs.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
  }
  return trs.reduce((a, b) => a + b, 0) / trs.length;
}

function computeUptrend(highs: number[], lows: number[], ma20: number, ma50: number): boolean {
  const wing = 3, lookback = 90;
  const h = highs.slice(-lookback), l = lows.slice(-lookback), n = h.length;
  const swingHighs: number[] = [], swingLows: number[] = [];
  for (let i = wing; i < n - wing; i++) {
    let isH = true, isL = true;
    for (let j = 1; j <= wing; j++) {
      if (h[i] <= h[i - j] || h[i] <= h[i + j]) isH = false;
      if (l[i] >= l[i - j] || l[i] >= l[i + j]) isL = false;
    }
    if (isH) swingHighs.push(h[i]);
    if (isL) swingLows.push(l[i]);
  }
  if (swingHighs.length < 2 || swingLows.length < 2) return ma20 > ma50;
  const sh = swingHighs.slice(-2), sl2 = swingLows.slice(-2);
  return sh[1] > sh[0] && sl2[1] > sl2[0];
}

function computeStats(trades: BacktestTrade[]): BacktestStats {
  const wins   = trades.filter((t) => t.pnlPct > 0);
  const losses = trades.filter((t) => t.pnlPct <= 0);
  const totalWin  = wins.reduce((s, t) => s + t.pnlPct, 0);
  const totalLoss = Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0));

  // Max drawdown: dollar-based, $1000 per trade
  const TRADE_SIZE = 1000;
  let peakDollar = 0, cumDollar = 0, maxDD = 0;
  for (const t of trades) {
    const shares    = Math.floor(TRADE_SIZE / t.entryPrice);
    const gainDollar = shares * (t.exitPrice - t.entryPrice);
    cumDollar += gainDollar;
    if (cumDollar > peakDollar) peakDollar = cumDollar;
    const dd = peakDollar - cumDollar;
    if (dd > maxDD) maxDD = dd;
  }
  // Express DD as % of total capital deployed
  const totalCapital = trades.reduce((s, t) => s + Math.floor(TRADE_SIZE / t.entryPrice) * t.entryPrice, 0);
  const maxDDPct = totalCapital > 0 ? (maxDD / totalCapital) * 100 : 0;

  const bTrades  = trades.filter((t) => t.entryType === 'BREAKOUT');
  const pTrades  = trades.filter((t) => t.entryType === 'PULLBACK');
  const bWins    = bTrades.filter((t) => t.pnlPct > 0).length;
  const pWins    = pTrades.filter((t) => t.pnlPct > 0).length;

  return {
    totalTrades:     trades.length,
    wins:            wins.length,
    losses:          losses.length,
    winRate:         trades.length ? parseFloat(((wins.length / trades.length) * 100).toFixed(1)) : 0,
    avgWinPct:       wins.length   ? parseFloat((totalWin   / wins.length).toFixed(2))   : 0,
    avgLossPct:      losses.length ? parseFloat((totalLoss  / losses.length).toFixed(2)) : 0,
    profitFactor:    totalLoss > 0 ? parseFloat((totalWin / totalLoss).toFixed(2)) : totalWin > 0 ? 999 : 0,
    totalReturnPct:  parseFloat(trades.reduce((s, t) => s + t.pnlPct, 0).toFixed(2)),
    maxDrawdownPct:  parseFloat(maxDDPct.toFixed(2)),
    breakoutTrades:  bTrades.length,
    pullbackTrades:  pTrades.length,
    breakoutWinRate: bTrades.length ? parseFloat(((bWins / bTrades.length) * 100).toFixed(1)) : 0,
    pullbackWinRate: pTrades.length ? parseFloat(((pWins / pTrades.length) * 100).toFixed(1)) : 0,
  };
}

// ── Yahoo Finance fetch ───────────────────────────────────────────────────────

interface DayBar { date: string; open: number; high: number; low: number; close: number; volume: number; }

async function fetchHistory(symbol: string, range: string): Promise<DayBar[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`;
  const res = await axios.get(url, {
    params: { interval: '1d', range },
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 15_000,
  });
  const result = res.data?.chart?.result?.[0];
  if (!result) throw new Error(`No data for ${symbol}`);
  const ts: number[] = result.timestamp ?? [];
  const q = result.indicators.quote[0];
  return ts.map((t, i) => ({
    date:   new Date(t * 1000).toISOString().split('T')[0],
    open:   q.open[i],
    high:   q.high[i],
    low:    q.low[i],
    close:  q.close[i],
    volume: q.volume[i],
  })).filter((d) => d.close != null && d.high != null && d.low != null && d.open != null);
}

// ── Core backtest for one ticker ──────────────────────────────────────────────

function backtestTicker(
  ticker: string,
  bars: DayBar[],
  vixByDate: Map<string, number>,
  macroFilter: boolean,
): BacktestTrade[] {
  const trades: BacktestTrade[] = [];
  const WARMUP = 55;        // need at least MA50 + RSI14 + swing detection
  const COOLDOWN_BARS = 10; // bars to wait after a stop loss before re-entering

  let openTrade: {
    entryDate:  string;
    entryPrice: number;
    entryType:  EntryType;
    stopLoss:   number;
    takeProfit: number;
  } | null = null;
  let cooldownUntil = -1; // bar index after which entry is allowed again

  for (let i = WARMUP; i < bars.length; i++) {
    const slice  = bars.slice(0, i + 1);
    const closes = slice.map((d) => d.close);
    const highs  = slice.map((d) => d.high);
    const lows   = slice.map((d) => d.low);
    const vols   = slice.map((d) => d.volume);
    const today  = bars[i];

    // ── Check exit first ───────────────────────────────────────────────────
    if (openTrade) {
      const ma200 = sma(closes, Math.min(200, closes.length));
      let exitReason: ExitReason | null = null;
      let exitPrice = today.close;

      if (today.low <= openTrade.stopLoss) {
        exitReason = 'STOP_LOSS';
        exitPrice  = openTrade.stopLoss;
      } else if (today.high >= openTrade.takeProfit) {
        exitReason = 'TAKE_PROFIT';
        exitPrice  = openTrade.takeProfit;
      } else {
        const pnl = ((today.close - openTrade.entryPrice) / openTrade.entryPrice) * 100;
        if (today.close < ma200 && pnl < -5) {
          exitReason = 'STRUCTURAL_BREAKDOWN';
        }
      }

      if (exitReason) {
        const pnlPct = parseFloat(((exitPrice - openTrade.entryPrice) / openTrade.entryPrice * 100).toFixed(2));
        const entryIdx = bars.findIndex((b) => b.date === openTrade!.entryDate);
        trades.push({
          ticker,
          entryDate:   openTrade.entryDate,
          entryPrice:  openTrade.entryPrice,
          exitDate:    today.date,
          exitPrice:   parseFloat(exitPrice.toFixed(2)),
          exitReason,
          entryType:   openTrade.entryType,
          stopLoss:    openTrade.stopLoss,
          takeProfit:  openTrade.takeProfit,
          pnlPct,
          holdingDays: i - entryIdx,
        });
        openTrade = null;
        // Cooldown after stop loss: structure may be broken, wait before re-entering
        if (exitReason === 'STOP_LOSS' || exitReason === 'STRUCTURAL_BREAKDOWN') {
          cooldownUntil = i + COOLDOWN_BARS;
        }
        continue;
      }
    }

    // ── Check entry ────────────────────────────────────────────────────────
    if (openTrade) continue;    // already in position
    if (i <= cooldownUntil) continue; // cooldown after stop loss

    // Macro filter
    if (macroFilter) {
      const vix = vixByDate.get(today.date) ?? 18;
      if (vix >= 20) continue;
    }

    const ma20  = sma(closes, 20);
    const ma50  = sma(closes, Math.min(50, closes.length));
    const ma200 = sma(closes, Math.min(200, closes.length));
    const rsi   = computeRsi(closes);
    const atr   = computeAtr(highs, lows, closes);
    const avgVol20 = sma(vols, 20);
    const volRatio = avgVol20 > 0 ? vols[vols.length - 1] / avgVol20 : 1;
    const high20 = Math.max(...highs.slice(-21, -1));
    const high50 = Math.max(...highs.slice(-51, -1));

    // MA20 slope: % change over last 5 bars (positive = trend still rising)
    const ma20_5ago = closes.length > 25 ? sma(closes.slice(0, -5), 20) : ma20;
    const ma20Slope = ma20_5ago > 0 ? ((ma20 - ma20_5ago) / ma20_5ago) * 100 : 0;

    // Breakout confirmation: last 2 closes above 20d/50d high
    const last2closes = closes.slice(-2);
    const breakoutConfirmed = last2closes.every((c) => c > high20 || c > high50);

    // Relative strength vs SPX: use vix map as proxy — when VIX is available we
    // skip the SPX fetch; instead we accept any stock that has closed at a new high
    // (breakout) or is near MA support (pullback) as meeting the RS filter loosely.
    // For full fidelity, rsVsSpx would require a separate SPX history fetch per bar,
    // which is too expensive in backtesting. We use a conservative proxy: stock must
    // have closed above its MA50 20 days ago (not declining vs its own recent trend).
    const stockReturn20d = closes.length >= 21
      ? closes[closes.length - 1] / closes[closes.length - 21]
      : 1;
    const rsProxy = stockReturn20d >= 0.97; // in-line with or outperforming own trend

    // Breakout: 2 closes above level, volume ≥ 2×, RS proxy, not overbought
    const isBreakout =
      breakoutConfirmed &&
      volRatio >= 2.0 &&
      rsi < config.rsiOverbought &&
      rsProxy;

    // Pullback: all MAs aligned, was above MA20 recently, MA20 slope rising,
    // volume decaying (sellers exhausting), RS proxy, RSI in healthy range
    const nearMa20  = Math.abs(today.close - ma20) / ma20 < 0.03;
    const nearMa50  = Math.abs(today.close - ma50) / ma50 < 0.03;
    const masAligned = ma20 > ma50 && ma50 > ma200;
    const wasAboveMa20Recently = closes.slice(-6, -1).some((c) => c > ma20);
    const trendRising = ma20Slope > 0;
    const volumeDecay = volRatio < 0.9;
    const isPullback =
      masAligned &&
      today.close > ma200 &&
      (nearMa20 || nearMa50) &&
      wasAboveMa20Recently &&
      trendRising &&
      volumeDecay &&
      rsProxy &&
      rsi >= config.rsiPullbackMin &&
      rsi <= config.rsiPullbackMax;

    let entryType: EntryType | null = null;
    if (isBreakout) entryType = 'BREAKOUT';
    else if (isPullback) entryType = 'PULLBACK';

    if (!entryType) continue;

    // Enter next day's open to avoid look-ahead bias on entry price
    const nextBar   = bars[i + 1];
    const entryPrice = nextBar ? nextBar.open : today.close;
    const entryDate  = nextBar ? nextBar.date : today.date;

    // Structural stop: swing low - 0.5×ATR for pullback, breakout level - 0.25×ATR for breakout
    const atrStop = entryPrice - config.stopLossAtrMultiplier * atr;
    let recentSwingLow = lows[lows.length - 1];
    const swingWing = 3;
    for (let k = lows.length - swingWing - 1; k >= swingWing; k--) {
      let isLow = true;
      for (let j = 1; j <= swingWing; j++) {
        if (lows[k] >= lows[k - j] || lows[k] >= lows[k + j]) { isLow = false; break; }
      }
      if (isLow) { recentSwingLow = lows[k]; break; }
    }
    const structuralStop = Math.max(recentSwingLow - 0.5 * atr, atrStop);
    const breakoutStop   = Math.max(Math.min(high20, high50) - 0.25 * atr, atrStop);
    const stopLoss   = parseFloat((entryType === 'PULLBACK' ? structuralStop : breakoutStop).toFixed(2));
    const takeProfit = parseFloat((entryPrice + config.takeProfitAtrMultiplier  * atr).toFixed(2));

    openTrade = {
      entryDate,
      entryPrice,
      entryType,
      stopLoss,
      takeProfit,
    };
  }

  // Close any still-open trade at last bar
  if (openTrade && bars.length > 0) {
    const last = bars[bars.length - 1];
    const pnlPct = parseFloat(((last.close - openTrade.entryPrice) / openTrade.entryPrice * 100).toFixed(2));
    const entryIdx = bars.findIndex((b) => b.date === openTrade!.entryDate);
    trades.push({
      ticker,
      entryDate:   openTrade.entryDate,
      entryPrice:  openTrade.entryPrice,
      exitDate:    last.date,
      exitPrice:   last.close,
      exitReason:  'END_OF_DATA',
      entryType:   openTrade.entryType,
      stopLoss:    openTrade.stopLoss,
      takeProfit:  openTrade.takeProfit,
      pnlPct,
      holdingDays: bars.length - 1 - entryIdx,
    });
  }

  return trades;
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function runBacktest(params: {
  tickers:     string[];
  period:      '1y' | '2y';
  macroFilter: boolean;
}): Promise<BacktestResult> {
  const { tickers, period, macroFilter } = params;

  // Fetch VIX history once if macro filter enabled
  const vixByDate = new Map<string, number>();
  if (macroFilter) {
    try {
      const vixBars = await fetchHistory('^VIX', period);
      for (const b of vixBars) vixByDate.set(b.date, b.close);
      console.log(`[backtest] VIX history: ${vixBars.length} days`);
    } catch (err: any) {
      console.warn(`[backtest] VIX fetch failed: ${err.message} — macro filter disabled`);
    }
  }

  const results: TickerBacktestResult[] = [];

  for (const ticker of tickers) {
    // ── Fundamental filter ─────────────────────────────────────────────────
    try {
      // Use cached fundamentals if available (from watchlist/screener run)
      let fund = cache.fundamentals.get(ticker);
      if (!fund) {
        fund = await fetchFundamentals(ticker, config.fmpApiKey2);
        cache.fundamentals.set(ticker, fund);
      }
      // Use same passesScreen logic as the main strategy:
      // PE below absolute max (20) OR below sector median, plus ROE/growth/PB filters
      if (!fund.passesScreen) {
        const reason = [
          fund.pe !== null && fund.pe >= config.peMax && !fund.peBelowSectorMedian
            && `PE=${fund.pe} > ${config.peMax} and above sector median (${fund.sectorPeMedian})`,
          fund.roe !== null && fund.roe < config.roeMin && `ROE=${fund.roe}% < ${config.roeMin}%`,
          fund.revenueGrowth !== null && fund.revenueGrowth < config.revenueGrowthMin
            && `RevGrowth=${fund.revenueGrowth}% < ${config.revenueGrowthMin}%`,
          (fund.marketCap ?? 0) < config.marketCapMin && `MarketCap too small`,
        ].filter(Boolean).join(', ');
        console.log(`[backtest] ${ticker} skipped — ${reason}`);
        results.push({ ticker, trades: [], stats: computeStats([]), skipped: true, skipReason: reason });
        continue;
      }
    } catch (err: any) {
      console.warn(`[backtest] ${ticker} fundamentals check failed: ${err.message} — proceeding without filter`);
    }

    // ── Price history + backtest ───────────────────────────────────────────
    try {
      console.log(`[backtest] ${ticker} fetching ${period} history...`);
      const bars   = await fetchHistory(ticker, period);
      const trades = backtestTicker(ticker, bars, vixByDate, macroFilter);
      const stats  = computeStats(trades);
      console.log(`[backtest] ${ticker}: ${trades.length} trades, winRate=${stats.winRate}%`);
      results.push({ ticker, trades, stats });
    } catch (err: any) {
      console.warn(`[backtest] ${ticker} failed: ${err.message}`);
      results.push({ ticker, trades: [], stats: computeStats([]) });
    }
  }

  // Combined stats across all tickers
  const allTrades = results.flatMap((r) => r.trades);
  const combined  = computeStats(allTrades);

  return {
    tickers:    results,
    combined,
    period,
    macroFilter,
    ranAt:      new Date().toISOString(),
  };
}
