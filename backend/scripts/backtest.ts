// Historical backtest of the live signal rules on daily Yahoo bars.
// Usage: node -r ts-node/register/transpile-only scripts/backtest.ts <cacheDir> [years=2]
// Known gaps: fundamentals are today's values (look-ahead), no earnings guard, no portfolio limits.
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { SP500 } from '../src/data/sp500';
import { buildPriceData, DailyBar } from '../src/services/price.service';
import { fetchFundamentals } from '../src/services/fundamentals.service';
import { generateSignal } from '../src/services/signal.service';
import { computeAdvisory } from '../src/services/exit.service';
import { limitPrice } from '../src/services/autotrade.service';
import { passesPrefilter } from '../src/jobs/screener.job';
import { toGicsSector } from '../src/data/industry-sectors';
import { config } from '../src/config';
import type { FundamentalData, MacroState } from '../src/types';
import type { OpenPosition } from '../src/types/positions';

const cacheDir = process.argv[2];
const years = parseFloat(process.argv[3] ?? '2');
if (!cacheDir) throw new Error('cacheDir required');
fs.mkdirSync(cacheDir, { recursive: true });

const SECTOR_ETF: Record<string, string> = {
  'Information Technology': 'XLK', 'Technology': 'XLK', 'Financials': 'XLF', 'Health Care': 'XLV',
  'Consumer Discretionary': 'XLY', 'Consumer Staples': 'XLP', 'Industrials': 'XLI', 'Energy': 'XLE',
  'Materials': 'XLB', 'Utilities': 'XLU', 'Real Estate': 'XLRE', 'Communication Services': 'XLC',
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loadBars(symbol: string): Promise<DailyBar[]> {
  const file = path.join(cacheDir, 'bars', `${symbol.replace(/[^A-Z0-9]/gi, '_')}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const res = await axios.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`, {
    params: { interval: '1d', range: `${Math.ceil(years) + 2}y` }, headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20_000,
  });
  const r = res.data.chart.result[0];
  const q = r.indicators.quote[0];
  const bars: DailyBar[] = (r.timestamp as number[]).map((t, i) => ({
    date: new Date(t * 1000).toISOString().slice(0, 10),
    open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] ?? 0,
  })).filter((b) => b.open != null && b.high != null && b.low != null && b.close != null);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(bars));
  await sleep(150);
  return bars;
}

async function loadFundamentals(tickers: string[]): Promise<Map<string, FundamentalData>> {
  const file = path.join(cacheDir, 'fundamentals.json');
  const saved: Record<string, FundamentalData> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const todo = tickers.filter((t) => !saved[t]);
  console.log(`[bt] fundamentals: ${tickers.length - todo.length} cached, ${todo.length} to fetch (~${Math.ceil(todo.length * 10 / 60)} min)`);
  for (const [i, t] of todo.entries()) {
    try {
      saved[t] = await fetchFundamentals(t, config.fmpApiKey2);
    } catch (err: any) {
      console.warn(`[bt] fundamentals ${t}: ${err.message}`);
    }
    if (i % 10 === 9) { fs.writeFileSync(file, JSON.stringify(saved)); console.log(`[bt] fundamentals ${i + 1}/${todo.length}`); }
    await sleep(10_000);  // half of the 60 req/min Finnhub quota, the live server shares the key
  }
  fs.writeFileSync(file, JSON.stringify(saved));
  return new Map(Object.entries(saved));
}

const sma = (v: number[], n: number) => { const s = v.slice(-n); return s.reduce((a, b) => a + b, 0) / s.length; };

type Trade = {
  ticker: string; setup: string; signalDate: string; entryDate: string; exitDate: string;
  entry: number; stop: number; target: number; exit: number; R: number; reason: string; days: number;
  fixedR: number; fixedReason: string; uniR: number; mfeR: number;
  vix: number; spxAboveMa200: boolean; spyAboveMa50: boolean; score: number; rr: number;
};

// Fixed stop / target from the fill day on; a bar touching both counts as a stop
function fixedExit(bars: DailyBar[], from: number, entry: number, stop: number, target: number) {
  const risk = entry - stop;
  for (let i = from; i < bars.length; i++) {
    const b = bars[i];
    if (i > from && b.open <= stop) return { R: (b.open - entry) / risk, reason: 'stop', i };
    if (b.low <= stop) return { R: -1, reason: 'stop', i };
    if (b.high >= target) return { R: (Math.max(i > from ? b.open : target, target) - entry) / risk, reason: 'target', i };
  }
  return { R: (bars[bars.length - 1].close - entry) / risk, reason: 'open', i: bars.length - 1 };
}

async function main() {
  const spx = await loadBars('^GSPC');
  const vix = await loadBars('^VIX');
  const hyg = await loadBars('HYG');
  const spy = await loadBars('SPY');
  const etfBars = new Map<string, DailyBar[]>();
  for (const etf of new Set(Object.values(SECTOR_ETF))) etfBars.set(etf, await loadBars(etf));

  const bars = new Map<string, DailyBar[]>();
  for (const [i, t] of SP500.entries()) {
    try { bars.set(t, await loadBars(t)); } catch (err: any) { console.warn(`[bt] bars ${t}: ${err.message}`); }
    if (i % 50 === 49) console.log(`[bt] bars ${i + 1}/${SP500.length}`);
  }

  const days = spx.map((b) => b.date);
  const startIdx = days.findIndex((d) => d >= new Date(Date.now() - years * 365.25 * 864e5).toISOString().slice(0, 10));
  const testDays = days.slice(startIdx);
  console.log(`[bt] test window ${testDays[0]} .. ${testDays[testDays.length - 1]} (${testDays.length} sessions)`);

  const index = (b: DailyBar[]) => new Map(b.map((x, i) => [x.date, i]));
  const idx = new Map([...bars].map(([t, b]) => [t, index(b)]));
  const spxIdx = index(spx), vixIdx = index(vix), hygIdx = index(hyg), spyIdx = index(spy);
  const etfIdx = new Map([...etfBars].map(([t, b]) => [t, index(b)]));
  const ret20 = (b: DailyBar[], i: number) => (i >= 20 ? b[i].close / b[i - 20].close : 1);
  const window = (b: DailyBar[], i: number) => b.slice(Math.max(0, i - 251), i + 1);  // ~1y, like the live fetch

  // Pass 1: which tickers ever pass the price prefilter (only those need fundamentals)
  const prefiltered = new Map<string, Set<string>>();
  for (const [t, b] of bars) {
    const ti = idx.get(t)!;
    for (const d of testDays) {
      const i = ti.get(d);
      if (i == null || i < 210) continue;
      if (passesPrefilter(buildPriceData(t, window(b, i), 1, 1))) {
        if (!prefiltered.has(t)) prefiltered.set(t, new Set());
        prefiltered.get(t)!.add(d);
      }
    }
  }
  console.log(`[bt] prefilter: ${prefiltered.size} tickers pass at least once`);
  const funds = await loadFundamentals([...prefiltered.keys()].sort());

  const trades: Trade[] = [];
  const control: number[] = [];
  const holdingUntil = new Map<string, string>();
  let signals = 0, expired = 0, belowStop = 0;

  for (const d of testDays) {
    const si = spxIdx.get(d)!;
    const spxCloses = spx.slice(0, si + 1).map((b) => b.close);
    const hi = hygIdx.get(d), vi = vixIdx.get(d), yi = spyIdx.get(d);
    if (hi == null || vi == null || yi == null) continue;
    const hygCloses = hyg.slice(0, hi + 1).map((b) => b.close);
    const spyCloses = spy.slice(0, yi + 1).map((b) => b.close);
    const macro = {
      vix: vix[vi].close,
      spxAboveMa200: spx[si].close >= sma(spxCloses, 200),
      hygAboveMa50: hyg[hi].close >= sma(hygCloses, 50),
    } as MacroState;
    const spyAboveMa50 = spy[yi].close >= sma(spyCloses, 50);
    const spxRet = ret20(spx, si);

    for (const [t, dates] of prefiltered) {
      if (!dates.has(d)) continue;
      const fund = funds.get(t);
      if (!fund) continue;
      const b = bars.get(t)!;
      const i = idx.get(t)!.get(d)!;
      const etf = SECTOR_ETF[toGicsSector(fund.sector)];
      const ei = etf ? etfIdx.get(etf)!.get(d) : undefined;
      const price = buildPriceData(t, window(b, i), spxRet, etf && ei != null ? ret20(etfBars.get(etf)!, ei) : null);

      // Control: every 5th prefiltered ticker-day, entry at next open, stop 2 ATR / target 4 ATR, fixed
      if (i + 1 < b.length && (i + t.length) % 5 === 0) {
        const e = b[i + 1].open;
        control.push(fixedExit(b, i + 1, e, e - 2 * price.atr, e + 4 * price.atr).R);
      }

      const s = await generateSignal(fund, price, macro, { nearEarnings: false, earningsDate: null });
      if (s.signal !== 'BUY' || !s.entryType) continue;
      signals++;
      if ((holdingUntil.get(t) ?? '') >= d) continue;
      if (i + 1 >= b.length) continue;

      const next = b[i + 1];
      const limit = limitPrice(s);
      if (next.open <= s.stopLoss) { belowStop++; continue; }
      const entry = next.open <= limit ? next.open : next.low <= limit ? limit : null;
      if (entry === null) { expired++; continue; }

      // Live management: stop / target during the session, trailing on the close
      const pos = { entryPrice: entry, stopLoss: s.stopLoss, originalStop: s.stopLoss, entryAtr: s.atr, sharesRemaining: 2 } as OpenPosition;
      const risk = entry - s.stopLoss;
      let exit = { price: b[b.length - 1].close, reason: 'open', j: b.length - 1 };
      let mfe = 0;
      for (let j = i + 1; j < b.length; j++) {
        const x = b[j];
        if (j > i + 1 && x.open <= pos.stopLoss) { exit = { price: x.open, reason: 'stop', j }; break; }
        if (x.low <= pos.stopLoss) { exit = { price: pos.stopLoss, reason: 'stop', j }; break; }
        mfe = Math.max(mfe, (x.high - entry) / risk);
        if (x.high >= s.takeProfit) { exit = { price: Math.max(j > i + 1 ? x.open : s.takeProfit, s.takeProfit), reason: 'target', j }; break; }
        const adv = computeAdvisory(pos, x.close);
        if (adv.recommendedStop) pos.stopLoss = adv.recommendedStop;
      }
      const fixed = fixedExit(b, i + 1, entry, s.stopLoss, s.takeProfit);
      const uni = fixedExit(b, i + 1, entry, entry - 2 * s.atr, entry + 4 * s.atr);
      holdingUntil.set(t, b[exit.j].date);
      trades.push({
        ticker: t, setup: s.entryType, signalDate: d, entryDate: next.date, exitDate: b[exit.j].date,
        entry, stop: s.stopLoss, target: s.takeProfit, exit: exit.price, R: (exit.price - entry) / risk,
        reason: exit.reason, days: exit.j - (i + 1), fixedR: fixed.R, fixedReason: fixed.reason, uniR: uni.R, mfeR: mfe,
        vix: macro.vix, spxAboveMa200: macro.spxAboveMa200, spyAboveMa50, score: s.score.total, rr: s.riskRewardRatio,
      });
    }
  }

  fs.writeFileSync(path.join(cacheDir, 'trades.json'), JSON.stringify({ trades, control }, null, 1));
  console.log(`[bt] BUY signals ${signals}, trades ${trades.length}, limit not reached ${expired}, opened below stop ${belowStop}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
