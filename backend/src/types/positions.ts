export interface ClosedTrade {
  id:         string;   // "${ticker}_${exitDate}"
  ticker:     string;
  entryDate:  string;
  exitDate:   string;
  entryPrice: number;
  exitPrice:  number;
  shares:     number;   // shares sold in this close
  pnlDollar:  number;
  pnlPct:     number;
  notes?:     string;
  source?:    'auto' | 'manual' | 'shadow';
  sector?:    string;
  entryType?: 'BREAKOUT' | 'PULLBACK' | 'RECOVERY';
  maxPrice?:  number;   // highest high while the position was open
  minPrice?:  number;   // lowest low while the position was open
  earningsDate?: string; // report the position was closed ahead of (earnings guard)
}

export interface PartialExit {
  shares:    number;
  price:     number;
  date:      string;
}

export interface OpenPosition {
  ticker:          string;
  entryPrice:      number;
  entryDate:       string;
  stopLoss:        number;   // current stop (can be updated by user)
  originalStop:    number;   // locked at entry — never changes
  takeProfit:      number;
  takeProfit2?:    number;
  shares:          number;   // original share count
  sharesRemaining: number;   // decreases after partial exits
  entryAtr:        number;   // ATR at entry — used for trailing stop math
  partialExits:    PartialExit[];
  source?:         'auto' | 'manual' | 'shadow';  // shadow: auto trade skipped for lack of cash or limits, tracked outside the account
  sector?:         string;
  entryType?:      'BREAKOUT' | 'PULLBACK' | 'RECOVERY';  // pattern the entry was based on
}

export type ExitReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'STRUCTURAL_BREAKDOWN' | 'TIME_EXIT' | 'EARNINGS';

export interface ExitSignal {
  ticker:        string;
  exitReason:    ExitReason;
  entryPrice:    number;
  currentPrice:  number;
  pnlPct:        number;
  recommendation: string;
}

export interface PositionAdvisory {
  recommendedStop:  number | null;   // trailing stop suggestion (null = no change needed)
  stopReason:       string  | null;  // e.g. "+1.5R достигнуто — стоп в безубыток"
  partialAvailable: boolean;         // true when price ≥ entry + 1R and shares > 1
}

export interface PositionWithStatus extends OpenPosition {
  currentPrice: number | null;
  pnlPct:       number | null;
  exitSignal:   ExitSignal | null;
  advisory:     PositionAdvisory | null;
}
