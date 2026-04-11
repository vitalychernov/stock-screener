export interface MacroState {
  vix: number;
  fedRate: number;
  fedRateChange: number;
  treasury10y: number;
  treasury10yChange: number;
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

export interface PositionSize {
  shares: number;
  dollarAmount: number;
  riskAmount: number;
  portfolioRiskPct: number;
}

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
  positionSize: PositionSize;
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
  sectorPeMedian: number;
  peBelowSectorMedian: boolean;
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
  refreshing: boolean;
  refreshTotal: number;
  refreshProcessed: number;
  signals: Signal[];
}

export type ExitReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'MACRO_RISK_OFF' | 'STRUCTURAL_BREAKDOWN';

export interface OpenPosition {
  ticker: string;
  entryPrice: number;
  entryDate: string;
  stopLoss: number;
  takeProfit: number;
  shares: number;
}

export interface ExitSignal {
  ticker: string;
  exitReason: ExitReason;
  entryPrice: number;
  currentPrice: number;
  pnlPct: number;
  recommendation: string;
}

export interface PositionWithStatus extends OpenPosition {
  currentPrice: number | null;
  pnlPct: number | null;
  exitSignal: ExitSignal | null;
}

export type ScreenerStatus = 'idle' | 'running' | 'done' | 'error';

export interface ScreenerState {
  status: ScreenerStatus;
  tickers: string[];
  totalAvailable: number | null;
  signals: Signal[];
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  source: 'finviz' | null;
}
