import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3001'),

  fredApiKey: process.env.FRED_API_KEY || '',
  // Finnhub: 60 req/min free, no daily limit — replaces FMP
  fmpApiKey:  process.env.FINNHUB_API_KEY  || '',
  fmpApiKey2: process.env.FINNHUB_API_KEY_2 || process.env.FINNHUB_API_KEY || '',

  // Macro thresholds
  vixThreshold: 20,
  fedRateMaxChange: 0.5,    // max acceptable rise in 3 months
  treasury10yMaxChange: 0.5,

  // Fundamental filters
  peMax: 20,
  pbMax: 3,
  roeMin: 10,               // %
  revenueGrowthMin: 5,      // %
  marketCapMin: 1_000_000_000, // $1B
  avgVolumeMin: 500_000,

  // Technical thresholds
  rsiOverbought: 70,
  rsiPullbackMin: 45,  // tightened per backtest: 40-55 → 45-58
  rsiPullbackMax: 58,
  volumeSpikeMultiplier: 2.0,  // raised per backtest: 1.5× gave too many false breakouts

  // Signal score threshold
  buyScoreMin: 70,

  // Risk/reward (2:1 R:R — 2.0×ATR stop gives room beyond normal noise)
  stopLossAtrMultiplier: 2.0,
  takeProfitAtrMultiplier: 4.0,

  // Cron schedule (every day at 6:00 AM)
  refreshCron: '0 6 * * *',

  universe: ([
    // Mega cap tech
    'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'AVGO',
    // Financials
    'JPM', 'BAC', 'WFC', 'GS', 'MS', 'V', 'MA', 'AXP', 'C',
    // Healthcare
    'UNH', 'JNJ', 'LLY', 'ABBV', 'MRK', 'TMO', 'ABT', 'AMGN', 'GILD', 'BMY',
    // Consumer
    'WMT', 'HD', 'COST', 'PG', 'KO', 'PEP', 'MCD', 'NKE', 'SBUX',
    // Energy
    'XOM', 'CVX', 'COP',
    // Industrials
    'CAT', 'HON', 'UPS', 'BA', 'GE',
    // Technology (non-mega)
    'CSCO', 'INTC', 'AMD', 'QCOM', 'TXN', 'IBM', 'ADBE', 'CRM', 'NOW', 'INTU',
    // Communication
    'NFLX', 'DIS', 'T', 'VZ',
    // Materials / Utilities
    'LIN', 'NEE',
    // Custom watchlist
    'SMCI', 'TMC', 'NVTS', 'NRGV', 'IONQ',
  ] as string[]),
};
