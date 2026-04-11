import axios from 'axios';
import { config } from '../config';
import { FundamentalData, MacroState, PriceData, Signal } from '../types';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.3-70b-versatile';

function fmtB(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (n >= 1e9)  return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6)  return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n}`;
}

function buildPrompt(
  fund: FundamentalData,
  price: PriceData,
  signal: Signal,
  macro: MacroState,
): string {
  const entryDesc = signal.entryType
    ? `${signal.signal} (${signal.entryType})`
    : signal.signal;

  return `Ты — опытный фундаментальный аналитик акций с доступом к актуальным данным (финансовые отчеты, Yahoo Finance, Gurufocus, Seeking Alpha, Bloomberg, SEC filings, FINRA, Finbox и т.д.).

С этого момента все вопросы в этой беседе касаются акции с тикером: ${fund.ticker}.
Если я не укажу другой тикер явно, всегда анализируй именно эту компанию.

Отвечай структурировано, используй последние доступные данные (по состоянию на 2026 год или самые свежие). Если нужны предположения — указывай их явно. Всегда старайся подкреплять цифры источниками или логикой.

--- ДАННЫЕ НАШЕЙ СИСТЕМЫ ПО ${fund.ticker} ---

Компания: ${fund.companyName} (${fund.sector})
Сигнал: ${entryDesc} | Скоринг: ${signal.score.total}/100
  · Fundamentals: ${signal.score.fundamentals}/40
  · Valuation:    ${signal.score.valuation}/30
  · Momentum:     ${signal.score.momentum}/20
  · Macro:        ${signal.score.macro}/10

ФУНДАМЕНТАЛ (Finnhub TTM):
  Market Cap:      ${fmtB(fund.marketCap)}
  P/E (TTM):       ${fund.pe != null ? fund.pe.toFixed(1) : '—'} (сектор медиана: ${fund.sectorPeMedian})
  P/B:             ${fund.pb != null ? fund.pb.toFixed(1) : '—'}
  ROE:             ${fund.roe != null ? fund.roe.toFixed(1) + '%' : '—'}
  Revenue Growth:  ${fund.revenueGrowth != null ? fund.revenueGrowth.toFixed(1) + '%' : '—'}
  Free Cash Flow:  ${fund.fcf != null ? fmtB(fund.fcf) : '—'}

ТЕХНИЧЕСКИЙ АНАЛИЗ:
  Цена:            $${price.price.toFixed(2)}
  MA20:            $${price.ma20.toFixed(2)} | MA50: $${price.ma50.toFixed(2)} | MA200: $${price.ma200.toFixed(2)}
  RSI (14):        ${price.rsi.toFixed(0)}
  ATR (14):        $${price.atr.toFixed(2)}
  Volume ratio:    ${price.volumeRatio.toFixed(2)}x (vs 20d avg)
  RS vs SPX:       ${price.rsVsSpx.toFixed(2)}x (20d) ${price.rsVsSpx >= 1 ? '↑ обгоняет рынок' : '↓ отстаёт от рынка'}
  RS vs Sector:    ${price.rsVsSector.toFixed(2)}x ${price.rsVsSector >= 1 ? '↑ лидер сектора' : '↓ отстаёт от сектора'}
  MA20 Slope:      ${price.ma20Slope.toFixed(2)}% (5d) ${price.ma20Slope > 0 ? '↑' : '↓'}
  Uptrend (HH/HL): ${price.isUptrend ? 'Да' : 'Нет'}
  Breakout conf.:  ${price.breakoutConfirmed ? 'Да (2 close выше уровня)' : 'Нет'}

РИСК-МЕНЕДЖМЕНТ:
  Stop Loss:       $${signal.stopLoss.toFixed(2)} (−${((signal.price - signal.stopLoss) / signal.price * 100).toFixed(1)}%)
  Take Profit:     $${signal.takeProfit.toFixed(2)} (+${((signal.takeProfit - signal.price) / signal.price * 100).toFixed(1)}%)
  R/R:             ${signal.riskRewardRatio.toFixed(1)}x
  ${signal.earningsDate ? `⚠ Ближайший отчёт: ${signal.earningsDate}` : 'Отчёт: нет в ближайшие 7 дней'}

МАКРО (рыночный режим):
  VIX:             ${macro.vix.toFixed(1)} | Режим: ${macro.riskOn ? 'RISK ON ✓' : 'RISK OFF ✗'}
  Fed Rate:        ${macro.fedRate.toFixed(2)}% (изм. за 3м: ${macro.fedRateChange >= 0 ? '+' : ''}${macro.fedRateChange.toFixed(2)}%)
  10Y Treasury:    ${macro.treasury10y.toFixed(2)}% (изм. за 3м: ${macro.treasury10yChange >= 0 ? '+' : ''}${macro.treasury10yChange.toFixed(2)}%)
  CPI:             ${macro.cpi.toFixed(1)}

---

Проанализируй акцию ${fund.ticker} по следующим пунктам:
1. Справедливая стоимость (DCF / multiples — покажи ключевые шаги и предположения)
2. Байбэки и их влияние на EPS и стоимость
3. Крупные объёмы и необычная рыночная активность
4. Инсайдерские сделки (последние 6–12 месяцев)
5. Сравнение с ключевыми конкурентами (3–5 метрик)
6. Ключевые финансовые метрики и тренды
7. Риски и катализаторы (краткосрочные и долгосрочные)
8. Прогноз на 1–3 года
9. Рекомендуемая доля в портфеле с учётом бета, волатильности и концентрации риска
10. Итоговое заключение: покупать / держать / избегать и почему

Отвечай максимально подробно, объективно и data-driven. Начинай прямо сейчас, отвечай на русском.`;
}

// Per-ticker cache — avoid re-querying on page refresh (TTL 30 min)
const aiCache = new Map<string, { analysis: string; generatedAt: string; expiresAt: number }>();
const AI_CACHE_TTL = 30 * 60 * 1000;

export async function getAiAnalysis(
  fund: FundamentalData,
  price: PriceData,
  signal: Signal,
  macro: MacroState,
): Promise<{ analysis: string; generatedAt: string; cached: boolean }> {
  const cached = aiCache.get(fund.ticker);
  if (cached && Date.now() < cached.expiresAt) {
    return { analysis: cached.analysis, generatedAt: cached.generatedAt, cached: true };
  }

  if (!config.groqApiKey) {
    throw new Error('GROQ_API_KEY not configured — add it to .env');
  }

  const prompt = buildPrompt(fund, price, signal, macro);

  let res;
  try {
    res = await axios.post(
      GROQ_URL,
      {
        model: GROQ_MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4,
        max_tokens: 4096,
      },
      {
        headers: {
          Authorization: `Bearer ${config.groqApiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: 60_000,
      },
    );
  } catch (axiosErr: any) {
    const errMsg = axiosErr.response?.data?.error?.message ?? axiosErr.message;
    const status = axiosErr.response?.status ?? '?';
    throw new Error(`Groq API error ${status}: ${errMsg}`);
  }

  const text: string =
    res.data?.choices?.[0]?.message?.content ?? 'Нет ответа от AI';

  const generatedAt = new Date().toISOString();
  aiCache.set(fund.ticker, { analysis: text, generatedAt, expiresAt: Date.now() + AI_CACHE_TTL });

  return { analysis: text, generatedAt, cached: false };
}
