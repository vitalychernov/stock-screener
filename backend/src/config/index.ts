import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3001'),
  // Frontend origins allowed to call the API (comma-separated)
  corsOrigins: (process.env.CORS_ORIGINS || 'https://stock-screener-xi.vercel.app,http://localhost:5173')
    .split(',').map((s) => s.trim()),

  fredApiKey:    process.env.FRED_API_KEY    || '',
  // Finnhub: 60 req/min free, no daily limit — replaces FMP
  fmpApiKey:     process.env.FINNHUB_API_KEY   || '',
  fmpApiKey2:    process.env.FINNHUB_API_KEY_2 || process.env.FINNHUB_API_KEY || '',
  // xAI Grok (primary) — https://console.x.ai
  grokApiKey:    process.env.GROK_API_KEY    || '',
  // Groq (fallback when Grok quota exhausted) — https://console.groq.com
  groqApiKey:    process.env.GROQ_API_KEY    || '',

  // Macro thresholds
  vixThreshold: 20,
  fedRateMaxChange: 0.5,    // max acceptable rise in 3 months
  treasury10yMaxChange: 0.5,

  // Fundamental filters (used in passesScreen + backtest)
  // Note: Finviz pre-filters Forward P/E < 30, EPS/Sales 5Y > 10%, Net Margin > 20%, D/E < 1
  // These are secondary checks on Finnhub TTM data
  peMax: 30,                // kept for scoring reference (not used in passesScreen)
  pbMax: 3,                 // kept for scoring reference (not used in passesScreen)
  roeMin: 5,                // % — relaxed from 10, Finviz NPM > 20% ensures quality
  revenueGrowthMin: 5,      // % — TTM revenue growth (Finnhub)
  marketCapMin: 1_000_000_000, // $1B
  avgVolumeMin: 500_000,

  // Technical thresholds
  rsiOverbought: 75,        // raised from 70 per Grok: сильный momentum часто идёт с RSI 70–80
  rsiPullbackMin: 40,  // widened per Grok review: 45-58 → 40-65 (was blocking CTRA at 44.9)
  rsiPullbackMax: 65,
  volumeSpikeMultiplier: 2.0,  // raised per backtest: 1.5× gave too many false breakouts

  // Signal score thresholds
  buyScoreMin: 70,
  recoveryScoreMin: 65,          // lower bar — trend still recovering

  // Recovery entry thresholds (MA50 reclaim after 15–30% correction)
  recoveryRsiMin: 40,
  recoveryRsiMax: 65,
  recoveryVolumeMin: 1.2,        // demand returning (vs <0.9 for pullback)
  recoveryRsMin: 0.95,           // recovering at least as fast as market
  recoveryBarsBelow: 5,          // min bars below MA50 in last 20 (confirms correction)
  recoveryCrossoverWindow: 3,    // crossover must have happened in last N bars

  // Risk/reward (2:1 R:R — 2.0×ATR stop gives room beyond normal noise)
  stopLossAtrMultiplier: 2.0,
  stopMinAtr: 1.0,               // structural stop kept within 1–3×ATR of the entry price
  stopMaxAtr: 3.0,
  takeProfitAtrMultiplier: 4.0,
  recoveryTakeProfitMultiplier: 3.0,  // more conservative — trend not yet confirmed

  // Evening run at 5:00 PM New York time (an hour after the close, so Yahoo has the final daily bar), weekdays only.
  // Scheduled in America/New_York so it does not shift with daylight saving time
  // Runs ~90 min after market close so Yahoo Finance has final EOD data
  refreshCron: process.env.REFRESH_CRON || '0 17 * * 1-5',

  // Paper trading (auto mode)
  autoTrade:      (process.env.AUTO_TRADE || 'off') as 'off' | 'paper',
  paperCapital:   parseFloat(process.env.PAPER_CAPITAL || '10000'),
  maxPositions:   parseInt(process.env.MAX_POSITIONS || '8'),
  maxPositionPct: parseFloat(process.env.MAX_POSITION_PCT || '20'),  // cap on one position's value, % of equity
  maxOpenRiskPct: 5,
  maxPerSector:   2,
  // Buys execute at the next open on the evening signals; monitor checks stops / targets during the session (America/New_York)
  premarketCron:  process.env.PREMARKET_CRON || '15 9 * * 1-5',
  executeCron:    process.env.EXECUTE_CRON || '40 9 * * 1-5',
  monitorCron:    process.env.MONITOR_CRON || '*/30 10-15 * * 1-5',

  universe: ([
    // Mega cap tech
    // 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'AVGO',
    // Financials
    // 'JPM', 'BAC', 'WFC', 'GS', 'MS', 'V', 'MA', 'AXP', 'C',
    // Healthcare
    // 'UNH', 'JNJ', 'LLY', 'ABBV', 'MRK', 'TMO', 'ABT', 'AMGN', 'GILD', 'BMY',
    // Consumer
    // 'WMT', 'HD', 'COST', 'PG', 'KO', 'PEP', 'MCD', 'NKE', 'SBUX',
    // Energy
    // 'XOM', 'CVX', 'COP',
    // Industrials
    // 'CAT', 'HON', 'UPS', 'BA', 'GE',
    // Technology (non-mega)
    // 'CSCO', 'INTC', 'AMD', 'QCOM', 'TXN', 'IBM', 'ADBE', 'CRM', 'NOW', 'INTU',
    // Communication
    // 'NFLX', 'DIS', 'T', 'VZ',
    // Materials / Utilities
    // 'LIN', 'NEE',
    // Custom watchlist
    // 'SMCI', 'TMC', 'NVTS', 'NRGV', 'IONQ',
    // 'GRRR', 'AMPX', 'IREN', 'LTBR', 'RDW', 'NMRA', 'SGML', 'SMR', 'WYFI', 'ZETA',
  ] as string[]),
};
