export interface MacroState {
  vix: number;
  fedRate: number;
  treasury10y: number;
  cpi: number;
  riskOn: boolean;
  updatedAt: string;
}

export interface FundamentalData {
  ticker: string;
  companyName: string;
  sector: string;
  marketCap: number;       // in USD
  pe: number | null;
  pb: number | null;
  roe: number | null;       // %
  revenueGrowth: number | null; // % YoY
  fcf: number | null;       // free cash flow (positive = good)
  avgVolume: number;
  passesScreen: boolean;
}

export interface PriceData {
  ticker: string;
  price: number;
  high20d: number;
  high50d: number;
  ma20: number;
  ma50: number;
  ma200: number;
  rsi: number;
  atr: number;
  avgVolume20d: number;
  currentVolume: number;
  volumeRatio: number;      // currentVolume / avgVolume20d
  priceHistory: { date: string; close: number; volume: number }[];
  updatedAt: string;
}

export interface ScoreBreakdown {
  fundamentals: number;   // 0–40
  valuation: number;      // 0–30
  momentum: number;       // 0–20
  macro: number;          // 0–10
  total: number;          // 0–100
}

export type SignalType = 'BUY' | 'HOLD' | 'SKIP';
export type EntryType = 'BREAKOUT' | 'PULLBACK' | null;

export interface Signal {
  ticker: string;
  companyName: string;
  sector: string;
  signal: SignalType;
  entryType: EntryType;
  score: ScoreBreakdown;
  price: number;
  stopLoss: number;        // price - 1.5 * ATR  (8–15%)
  takeProfit: number;      // price + 3 * ATR   (20–50%)
  riskRewardRatio: number;
  reasons: string[];
  updatedAt: string;
}

export interface StockDetail {
  fundamental: FundamentalData;
  price: PriceData;
  signal: Signal;
}

export type ScreenerStatus = 'idle' | 'running' | 'done' | 'error';

export interface ScreenerState {
  status: ScreenerStatus;
  tickers: string[];
  signals: Signal[];
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  source: 'finviz' | null;
}

export interface AppCache {
  macro: MacroState | null;
  fundamentals: Map<string, FundamentalData>;
  prices: Map<string, PriceData>;
  signals: Signal[];
  lastRefresh: string | null;
  screener: ScreenerState;
}
