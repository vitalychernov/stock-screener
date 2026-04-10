export interface MacroState {
  vix: number;
  fedRate: number;
  treasury10y: number;
  cpi: number;
  riskOn: boolean;
  updatedAt: string;
}

export interface ScoreBreakdown {
  fundamentals: number;
  valuation: number;
  momentum: number;
  macro: number;
  total: number;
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
  stopLoss: number;
  takeProfit: number;
  riskRewardRatio: number;
  reasons: string[];
  updatedAt: string;
}

export interface FundamentalData {
  ticker: string;
  companyName: string;
  sector: string;
  marketCap: number;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  revenueGrowth: number | null;
  fcf: number | null;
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
  volumeRatio: number;
  priceHistory: { date: string; close: number; volume: number }[];
  updatedAt: string;
}

export interface StockDetail {
  fundamental?: FundamentalData;
  price?: PriceData;
  signal?: Signal;
}

export interface SignalsResponse {
  count: number;
  lastRefresh: string | null;
  signals: Signal[];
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
