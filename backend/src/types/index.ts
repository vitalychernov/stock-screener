export interface MacroState {
  vix: number;
  fedRate: number;
  fedRateChange: number;      // change vs 3 months ago
  treasury10y: number;
  treasury10yChange: number;  // change vs 3 months ago
  cpi: number;
  spxPrice: number;
  spxMa200: number;
  spxAboveMa200: boolean;
  hygPrice: number;           // HYG (High Yield ETF) last close
  hygMa50: number;            // HYG 50-day MA
  hygAboveMa50: boolean;      // credit markets OK (no credit stress)
  riskOn: boolean;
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
  revenueGrowth: number | null;     // TTM YoY
  revenueGrowthQoQ: number | null;  // latest quarter YoY (more current)
  fcf: number | null;
  avgVolume: number;
  sectorPeMedian: number;
  peBelowSectorMedian: boolean;
  passesScreen: boolean;
  // Extended metrics
  netMargin: number | null;         // net profit margin TTM %
  grossMargin: number | null;       // gross margin TTM %
  operatingMargin: number | null;   // operating margin TTM %
  debtToEquity: number | null;      // total debt / equity
  ps: number | null;                // price/sales TTM
  epsGrowth3Y: number | null;       // EPS CAGR 3Y %
  epsGrowth5Y: number | null;       // EPS CAGR 5Y %
  revenueGrowth3Y: number | null;   // revenue CAGR 3Y %
  revenueGrowth5Y: number | null;   // revenue CAGR 5Y %
  beta: number | null;              // market beta (volatility vs S&P500)
  roa: number | null;               // return on assets TTM %
  cash: number | null;              // total cash ($)
  // Analyst data
  analystTargetMean: number | null; // consensus price target
  analystTargetHigh: number | null;
  analystTargetLow: number | null;
  analystBuy: number;               // strong buy + buy count
  analystHold: number;
  analystSell: number;              // sell + strong sell count
  // Earnings surprise — последний квартал (actual vs estimate, %)
  earningsSurprise: number | null;  // >0 = beat, <0 = miss
  earningsSurpriseQuarter: string | null; // период, напр. "2024-12-31"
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
  adx: number;              // ADX(14), Wilder
  isUptrend: boolean;       // true if HH/HL structure detected (falls back to MA20>MA50)
  ma20Slope: number;        // % change of MA20 over last 5 bars (positive = rising trend)
  recentSwingLow: number;   // most recent swing low for structural stop placement
  rsVsSpx: number;          // stock return / SPX return over last 20 days (>1 = outperforming)
  rsVsSpxSlope: number;     // RS vs SPX now minus RS vs SPX 10 days ago (positive = RS line rising)
  rsVsSector: number;       // stock return / sector ETF return over last 20 days (>1 = sector leader)
  high63d: number;          // 3-month high (63 trading days) for breakout detection
  high52w: number;          // 52-week high for take profit targeting
  breakoutConfirmed: boolean; // last 2 closes above 3-month high (no false breakout)
  priceHistory: { date: string; open: number; high: number; low: number; close: number; volume: number }[];
  updatedAt: string;
}

export interface ScoreBreakdown {
  fundamentals: number;   // 0–32
  valuation: number;      // 0–30
  momentum: number;       // 0–28
  macro: number;          // 0–10
  total: number;          // 0–100
}

export type SignalType = 'BUY' | 'HOLD' | 'SKIP';
export type EntryType = 'BREAKOUT' | 'PULLBACK' | 'RECOVERY' | null;
export type SetupBlock = 'screen' | 'earnings' | 'score' | 'rr' | null;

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
  takeProfit2?: number;
  riskRewardRatio: number;
  // Position sizing at default 1% portfolio risk ($10k portfolio)
  positionSize: PositionSize;
  atr: number;              // ATR at signal time — passed to position for trailing stop math
  reasons: string[];
  earningsDate: string | null;  // nearest upcoming earnings (null = none within 7 days)
  waitFor: string | null;       // what to wait for before entering (HOLD signals)
  setup: EntryType;             // pattern that matched even if it did not become BUY (breakout > pullback > recovery)
  blockedBy: SetupBlock;        // why the matched pattern did not become BUY
  updatedAt: string;
}

export interface FunnelEntry {
  date:       string;          // trading day, America/New_York
  vix:        number;
  riskOn:     boolean;
  universe:   number | null;   // tickers in the static list
  candidates: number;          // passed the price-only prefilter
  analyzed:   number;          // full pipeline signals (watchlist + screener)
  buy:        number;
  hold:       number;
  skip:       number;
  strong:     number;          // not SKIP and score >= BUY threshold
  strongRrBelow2: number;      // of strong, how many fail R:R >= 2
  buys:       string[];
  nearMisses: { ticker: string; sector: string; score: number; rr: number; waitFor: string | null }[];
  // per pattern: how many names matched it and what stopped the rest (absent in entries before this field existed)
  setups?: Record<'BREAKOUT' | 'PULLBACK' | 'RECOVERY', SetupStats>;
  // every name with score >= 65 that is not SKIP, to check later whether the filters cut winners (absent in older entries)
  strongList?: StrongCandidate[];
  // limit orders produced by this evening's BUY signals and what became of them (absent in older entries)
  orders?: OrderRecord[];
}

export interface StrongCandidate {
  ticker:    string;
  signal:    SignalType;
  setup:     EntryType;
  blockedBy: SetupBlock;
  score:     number;
  scoreParts: Omit<ScoreBreakdown, 'total'>;
  adx:       number | null;
  high63d:   number | null;
  high52w:   number | null;
  atr:       number;
  rsVsSpx:   number | null;
  rsVsSector: number | null;
  rr:        number;
  price:     number;
  stop:      number;
  target:    number;
  waitFor:   string | null;
}

export interface OrderRecord {
  ticker:  string;
  setup:   EntryType;
  limit:   number;
  close:   number;   // signal close
  stop:    number;
  target:  number;
  status:  'PENDING' | 'FILLED' | 'SKIPPED' | 'EXPIRED';
  reason?: string;
  day?:    string;   // session the order was settled in (America/New_York)
  open?:   number;   // that session's bar
  high?:   number;
  low?:    number;
  fill?:   number;
}

export interface SetupStats {
  matched:  number;
  buy:      number;
  rr:       number;   // blocked by R:R < 2
  score:    number;   // blocked by the score threshold
  earnings: number;   // blocked by an upcoming report
  screen:   number;   // blocked by the fundamental screen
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
  totalAvailable: number | null;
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
  refreshing: boolean;
  refreshTotal: number;
  refreshProcessed: number;
  screener: ScreenerState;
  positions: import('./positions').OpenPosition[];
  trades:    import('./positions').ClosedTrade[];
}
