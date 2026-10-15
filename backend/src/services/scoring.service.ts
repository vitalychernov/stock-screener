import { FundamentalData, MacroState, PriceData, ScoreBreakdown } from '../types';
import { config } from '../config';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function scoreFundamentals(fund: FundamentalData): number {
  let score = 0;

  // ROE (max 15 pts) — original weight preserved
  if (fund.roe != null) {
    if (fund.roe > 25) score += 15;
    else if (fund.roe > 15) score += 10;
    else if (fund.roe > config.roeMin) score += 5;
  }

  // Revenue growth TTM YoY (max 15 pts) — original weight preserved
  if (fund.revenueGrowth != null) {
    if (fund.revenueGrowth > 20) score += 15;
    else if (fund.revenueGrowth > 10) score += 10;
    else if (fund.revenueGrowth > config.revenueGrowthMin) score += 5;
  }

  // FCF Yield (FCF / MarketCap) — нормализован, справедлив для любого размера компании
  // >8% = высокое качество денежного потока, >4% = солидно, >0% = положительно
  if (fund.fcf != null && fund.marketCap > 0) {
    const fcfYield = (fund.fcf / fund.marketCap) * 100;
    if (fcfYield > 8) score += 10;
    else if (fcfYield > 4) score += 7;
    else if (fcfYield > 0) score += 4;
  }

  // ── Bonus fields (null-safe — no penalty when data unavailable) ───────────

  // Revenue growth QoQ — more recent quarter, signals acceleration (bonus up to 5 pts)
  if (fund.revenueGrowthQoQ != null) {
    if (fund.revenueGrowthQoQ > 20) score += 5;
    else if (fund.revenueGrowthQoQ > 10) score += 3;
    else if (fund.revenueGrowthQoQ > 5) score += 1;
  }

  // Net margin — profitability quality (bonus up to 8 pts)
  if (fund.netMargin != null) {
    if (fund.netMargin > 25) score += 8;
    else if (fund.netMargin > 15) score += 5;
    else if (fund.netMargin > 5) score += 2;
  }

  // EPS growth 5Y CAGR — long-term earnings power (bonus up to 5 pts)
  if (fund.epsGrowth5Y != null) {
    if (fund.epsGrowth5Y > 30) score += 5;
    else if (fund.epsGrowth5Y > 15) score += 3;
    else if (fund.epsGrowth5Y > 5) score += 1;
  }

  // Debt/Equity — reward low leverage (bonus up to 5 pts)
  if (fund.debtToEquity != null) {
    if (fund.debtToEquity < 0.5) score += 5;
    else if (fund.debtToEquity < 1.0) score += 3;
    else if (fund.debtToEquity < 2.0) score += 1;
  }

  // Earnings surprise — последний квартал (bonus up to 5 pts)
  // Позитивный сюрприз = компания превышает ожидания → сильный краткосрочный катализатор
  if (fund.earningsSurprise != null) {
    if (fund.earningsSurprise > 10) score += 5;      // beat > 10% — сильный сюрприз
    else if (fund.earningsSurprise > 5) score += 3;  // beat > 5% — умеренный
    else if (fund.earningsSurprise > 0) score += 1;  // небольшой beat
    // miss (< 0) — не штрафуем, просто не даём бонус
  }

  return clamp(score, 0, 32);
}

function scoreValuation(fund: FundamentalData, price?: number): number {
  let score = 0;

  // P/E (max 15 pts) — original weight preserved
  if (fund.pe == null) {
    score += 5; // no P/E data = neutral
  } else if (fund.pe > 0) {
    if (fund.pe < 10) score += 15;
    else if (fund.pe < 15) score += 12;
    else if (fund.pe < 20) score += 8;
    else if (fund.pe < 30) score += 3;
  }
  // P/E <= 0 (losses) — no points

  // P/B (max 8 pts) — снижен с 15: плохо работает в tech (NVDA P/B=40 ≠ плохая компания)
  // Высвобожденные 7pts перераспределены в P/S и analyst upside — более универсальные метрики
  if (fund.pb != null && fund.pb > 0) {
    if (fund.pb < 1) score += 8;
    else if (fund.pb < 2) score += 6;
    else if (fund.pb < config.pbMax) score += 4;
    else score += 1;
  } else {
    score += 3;
  }

  // ── Bonus fields (null-safe) ──────────────────────────────────────────────

  // P/S TTM — универсальная метрика для growth и tech (bonus up to 9 pts, повышен с 6)
  if (fund.ps != null && fund.ps > 0) {
    if (fund.ps < 1) score += 9;         // очень дёшево по выручке
    else if (fund.ps < 3) score += 6;
    else if (fund.ps < 6) score += 3;
  }

  // Analyst price target upside (bonus up to 10 pts, повышен с 6)
  // Консенсус аналитиков — агрегированный взгляд на справедливую стоимость
  if (fund.analystTargetMean != null && price != null && price > 0) {
    const upside = (fund.analystTargetMean - price) / price;
    if (upside > 0.3) score += 10;       // >30% апсайд — сильный потенциал
    else if (upside > 0.2) score += 7;   // >20% апсайд
    else if (upside > 0.1) score += 4;   // >10% апсайд
  }

  return clamp(score, 0, 30);
}

export const MOMENTUM_MAX = 28;

export function volumeScore(volumeRatio: number): number {
  if (volumeRatio > 2) return 5;
  if (volumeRatio > 1.5) return 3;
  if (volumeRatio > 1) return 1;
  return 0;
}

function scoreMomentum(price: PriceData): number {
  let score = 0;

  // Price vs moving averages (max 10 pts)
  if (price.price > price.ma50) score += 5;
  if (price.price > price.ma200) score += 5;

  // RSI zone (max 6 pts) — вес увеличен: momentum-акции часто в зоне 50–70
  if (price.rsi >= 50 && price.rsi < 70) score += 6;
  else if (price.rsi >= 40 && price.rsi < 50) score += 3;

  // Volume (max 5 pts)
  score += volumeScore(price.volumeRatio);

  // Relative strength vs SPX over 20 days (max 5 pts) — вес повышен: RS = главный фильтр
  if (price.rsVsSpx >= 1.1) score += 5;        // явный лидер рынка
  else if (price.rsVsSpx >= 1.0) score += 3;   // опережает рынок
  else if (price.rsVsSpx >= 0.97) score += 1;  // в рамках рынка

  // Relative strength vs sector ETF (max 3 pts — лидер сектора)
  if (price.rsVsSector >= 1.05) score += 3;    // явно лучше сектора
  else if (price.rsVsSector >= 1.0) score += 1; // лучше сектора

  // RS slope bonus: RS line rising = stock strengthening vs market during pullback (max 2 pts)
  if (price.rsVsSpxSlope > 0.02) score += 2;  // RS line clearly rising
  else if (price.rsVsSpxSlope > 0) score += 1; // RS line slightly rising

  return clamp(score, 0, MOMENTUM_MAX);
}

function scoreMacro(macro: MacroState): number {
  let score = 0;

  // VIX (max 10 pts)
  if (macro.vix < 15) score += 10;
  else if (macro.vix < 20) score += 7;
  else if (macro.vix < 25) score += 4;
  else score += 1;

  // SPX vs MA200 — бычий/медвежий рынок (бонус 3 pts)
  if (macro.spxAboveMa200) score += 3;

  // HYG vs MA50 — ранний индикатор кредитного стресса (бонус 2 pts)
  if (macro.hygAboveMa50) score += 2;

  return clamp(score, 0, 15);
}

export function computeScore(
  fund: FundamentalData,
  price: PriceData,
  macro: MacroState,
): ScoreBreakdown {
  const fundamentals = scoreFundamentals(fund);
  const valuation = scoreValuation(fund, price.price);
  const momentum = scoreMomentum(price);
  const macroScore = scoreMacro(macro);
  const total = fundamentals + valuation + momentum + macroScore;

  return {
    fundamentals,
    valuation,
    momentum,
    macro: macroScore,
    total,
  };
}
