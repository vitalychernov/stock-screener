export interface OpenPosition {
  ticker: string;
  entryPrice: number;
  entryDate: string;
  stopLoss: number;
  takeProfit: number;
  shares: number;
}

export type ExitReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'MACRO_RISK_OFF' | 'STRUCTURAL_BREAKDOWN';

export interface ExitSignal {
  ticker: string;
  exitReason: ExitReason;
  entryPrice: number;
  currentPrice: number;
  pnlPct: number;
  recommendation: string;
}
