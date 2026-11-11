export interface MacroState {
  vix: number;
  fedRate: number;
  fedRateChange: number;
  treasury10y: number;
  treasury10yChange: number;
  cpi: number;
  spxPrice: number;
  spxMa200: number;
  spxAboveMa200: boolean;
  hygPrice: number;
  hygMa50: number;
  hygAboveMa50: boolean;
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
export type EntryType = 'BREAKOUT' | 'PULLBACK' | 'RECOVERY' | null;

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
  positionSize: PositionSize;
  atr: number;
  reasons: string[];
  earningsDate: string | null;
  waitFor: string | null;
  setup?: EntryType;            // pattern that formed even if it did not become BUY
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
  revenueGrowth: number | null;      // TTM YoY
  revenueGrowthQoQ: number | null;   // latest quarter YoY
  fcf: number | null;
  avgVolume: number;
  sectorPeMedian: number;
  peBelowSectorMedian: boolean;
  passesScreen: boolean;
  // Extended metrics
  netMargin: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  debtToEquity: number | null;
  ps: number | null;
  epsGrowth3Y: number | null;
  epsGrowth5Y: number | null;
  revenueGrowth3Y: number | null;
  revenueGrowth5Y: number | null;
  beta: number | null;
  roa: number | null;
  cash: number | null;
  // Analyst data
  analystTargetMean: number | null;
  analystTargetHigh: number | null;
  analystTargetLow: number | null;
  analystBuy: number;
  analystHold: number;
  analystSell: number;
  // Earnings surprise
  earningsSurprise: number | null;
  earningsSurpriseQuarter: string | null;
}

export interface PriceData {
  ticker: string;
  price: number;
  high20d: number;
  high50d: number;
  high63d: number;
  ma20: number;
  ma50: number;
  ma200: number;
  rsi: number;
  atr: number;
  avgVolume20d: number;
  currentVolume: number;
  volumeRatio: number;
  isUptrend: boolean;
  ma20Slope: number;
  recentSwingLow: number;
  rsVsSpx: number;
  rsVsSpxSlope: number;
  rsVsSector: number;
  breakoutConfirmed: boolean;
  priceHistory: { date: string; open: number; high: number; low: number; close: number; volume: number }[];
  updatedAt: string;
}

export interface StockDetail {
  fundamental?: FundamentalData;
  price?: PriceData;
  signal?: Signal;
}

export interface AiVerdict {
  verdict: 'BUY' | 'WATCH' | 'AVOID';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  fairValue: string | null;
  shortReason: string;
}

export interface SignalsResponse {
  count: number;
  lastRefresh: string | null;
  refreshing: boolean;
  refreshTotal: number;
  refreshProcessed: number;
  signals: Signal[];
}

export type ExitReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'STRUCTURAL_BREAKDOWN' | 'TIME_EXIT';

export interface ClosedTrade {
  id:         string;
  ticker:     string;
  entryDate:  string;
  exitDate:   string;
  entryPrice: number;
  exitPrice:  number;
  shares:     number;
  pnlDollar:  number;
  pnlPct:     number;
  notes?:     string;
  source?:    'auto' | 'manual' | 'shadow';
  entryType?: 'BREAKOUT' | 'PULLBACK' | 'RECOVERY';
}

export interface PartialExit {
  shares: number;
  price:  number;
  date:   string;
}

export interface OpenPosition {
  ticker:          string;
  entryPrice:      number;
  entryDate:       string;
  stopLoss:        number;
  originalStop:    number;
  takeProfit:      number;
  takeProfit2?:    number;
  shares:          number;
  sharesRemaining: number;
  entryAtr:        number;
  partialExits:    PartialExit[];
  source?:         'auto' | 'manual' | 'shadow';
  entryType?:      'BREAKOUT' | 'PULLBACK' | 'RECOVERY';
}

export interface ExitSignal {
  ticker: string;
  exitReason: ExitReason;
  entryPrice: number;
  currentPrice: number;
  pnlPct: number;
  recommendation: string;
}

export interface PositionAdvisory {
  recommendedStop:  number | null;
  stopReason:       string | null;
  partialAvailable: boolean;
}

export interface PaperPortfolio {
  enabled:       boolean;
  capital:       number;
  realizedPnl:   number;
  unrealizedPnl: number;
  equity:        number;
  cash:          number;
  invested:      number;
  openRisk:      number;
  openRiskPct:   number;
  positions:     number;
  maxOpenRiskPct: number;
  closedTrades:  number;
  wins:          number;
}

export interface PositionWithStatus extends OpenPosition {
  currentPrice: number | null;
  pnlPct:       number | null;
  exitSignal:   ExitSignal | null;
  advisory:     PositionAdvisory | null;
}

// ── Backtest ──────────────────────────────────────────────────────────────────

export type BacktestExitReason = 'STOP_LOSS' | 'TAKE_PROFIT' | 'STRUCTURAL_BREAKDOWN' | 'END_OF_DATA';
export type BacktestEntryType  = 'BREAKOUT'  | 'PULLBACK';

export interface BacktestTrade {
  ticker:      string;
  entryDate:   string;
  entryPrice:  number;
  exitDate:    string;
  exitPrice:   number;
  exitReason:  BacktestExitReason;
  entryType:   BacktestEntryType;
  stopLoss:    number;
  takeProfit:  number;
  pnlPct:      number;
  holdingDays: number;
}

export interface BacktestStats {
  totalTrades:     number;
  wins:            number;
  losses:          number;
  winRate:         number;
  avgWinPct:       number;
  avgLossPct:      number;
  profitFactor:    number;
  totalReturnPct:  number;
  maxDrawdownPct:  number;
  breakoutTrades:  number;
  pullbackTrades:  number;
  breakoutWinRate: number;
  pullbackWinRate: number;
}

export interface TickerBacktestResult {
  ticker:      string;
  trades:      BacktestTrade[];
  stats:       BacktestStats;
  skipped?:    boolean;
  skipReason?: string;
}

export interface BacktestResult {
  tickers:     TickerBacktestResult[];
  combined:    BacktestStats;
  period:      string;
  macroFilter: boolean;
  ranAt:       string;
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

export type SetupName = 'BREAKOUT' | 'PULLBACK' | 'RECOVERY';

export interface SetupStats {
  matched:  number;
  buy:      number;
  rr:       number;
  score:    number;
  earnings: number;
  screen:   number;
}

export interface FunnelEntry {
  date:       string;
  vix:        number;
  riskOn:     boolean;
  universe:   number | null;
  candidates: number;
  analyzed:   number;
  buy:        number;
  hold:       number;
  skip:       number;
  strong:     number;
  strongRrBelow2: number;
  buys:       string[];
  nearMisses: { ticker: string; sector: string; score: number; rr: number; waitFor: string | null }[];
  setups?:    Record<SetupName, SetupStats>;
  orders?:    OrderRecord[];
}

export interface OrderRecord {
  ticker:  string;
  setup:   SetupName | null;
  limit:   number;
  status:  'PENDING' | 'FILLED' | 'SKIPPED' | 'EXPIRED';
  reason?: string;
  open?:   number;
  low?:    number;
  fill?:   number;
}
