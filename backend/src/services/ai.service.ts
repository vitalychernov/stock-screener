import axios from 'axios';
import { config } from '../config';
import { FundamentalData, MacroState, PriceData, Signal } from '../types';

const GROK_URL  = 'https://api.x.ai/v1/chat/completions';
const GROK_MODEL = 'grok-3-mini';

const GROQ_URL  = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.3-70b-versatile';

export interface AiVerdict {
  verdict: 'BUY' | 'WATCH' | 'AVOID';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  fairValue: string | null;
  shortReason: string;
}

function fmtB(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (n >= 1e9)  return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6)  return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n}`;
}

export function buildSystemPrompt(): string {
  return `Ты — опытный фундаментальный аналитик акций с доступом к актуальным данным (финансовые отчеты, Yahoo Finance, Gurufocus, Seeking Alpha, Bloomberg, SEC filings, FINRA, Finbox и т.д.).

Отвечай структурировано, используй последние доступные данные (по состоянию на 2026 год или самые свежие). Если нужны предположения — указывай их явно. Всегда старайся подкреплять цифры источниками или логикой.

Правило срабатывания: Когда пользователь присылает блок данных, начинающийся со строки
--- ДАННЫЕ НАШЕЙ СИСТЕМЫ ПО [ТИКЕР] ---
→ Сразу начинай ответ строго с блока вердикта в следующем формате (без отступов, без markdown):

VERDICT: BUY|WATCH|AVOID
CONFIDENCE: HIGH|MEDIUM|LOW
FAIR_VALUE: $XXX или N/A
SHORT_REASON: одно предложение на русском — ключевой аргумент за или против
---

После блока вердикта проанализируй акцию по следующим пунктам:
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

Отвечай максимально подробно, объективно и data-driven. Отвечай на русском.`;
}

export function buildDataBlock(
  fund: FundamentalData,
  price: PriceData,
  signal: Signal,
  macro: MacroState,
): string {
  const entryDesc = signal.entryType
    ? `${signal.signal} (${signal.entryType})`
    : signal.signal;

  const fcfYield = fund.fcf != null && fund.marketCap > 0
    ? ((fund.fcf / fund.marketCap) * 100).toFixed(1) + '%'
    : '—';

  return `--- ДАННЫЕ НАШЕЙ СИСТЕМЫ ПО ${fund.ticker} ---

Компания: ${fund.companyName} (${fund.sector})
Сигнал: ${entryDesc} | Скоринг: ${signal.score.total}/100
  · Fundamentals: ${signal.score.fundamentals}/32
  · Valuation:    ${signal.score.valuation}/30
  · Momentum:     ${signal.score.momentum}/28
  · Macro:        ${signal.score.macro}/10

ФУНДАМЕНТАЛ (Finnhub):
  Market Cap:      ${fmtB(fund.marketCap)}${fund.cash != null ? ' | Cash: ' + fmtB(fund.cash) : ''}
  Beta:            ${fund.beta != null ? fund.beta.toFixed(2) : '—'}
  P/E (TTM):       ${fund.pe != null ? fund.pe.toFixed(1) : '—'} (сектор медиана: ${fund.sectorPeMedian})
  P/B:             ${fund.pb != null ? fund.pb.toFixed(1) : '—'} | P/S (TTM): ${fund.ps != null ? fund.ps.toFixed(2) : '—'}
  ROE:             ${fund.roe != null ? fund.roe.toFixed(1) + '%' : '—'} | ROA: ${fund.roa != null ? fund.roa.toFixed(1) + '%' : '—'}
  Revenue Growth:  ${fund.revenueGrowth != null ? fund.revenueGrowth.toFixed(1) + '%' : '—'} TTM | ${fund.revenueGrowthQoQ != null ? fund.revenueGrowthQoQ.toFixed(1) + '%' : '—'} QoQ | 3Y CAGR: ${fund.revenueGrowth3Y != null ? fund.revenueGrowth3Y.toFixed(1) + '%' : '—'} | 5Y CAGR: ${fund.revenueGrowth5Y != null ? fund.revenueGrowth5Y.toFixed(1) + '%' : '—'}
  EPS Growth:      3Y CAGR: ${fund.epsGrowth3Y != null ? fund.epsGrowth3Y.toFixed(1) + '%' : '—'} | 5Y CAGR: ${fund.epsGrowth5Y != null ? fund.epsGrowth5Y.toFixed(1) + '%' : '—'}
  Net Margin:      ${fund.netMargin != null ? fund.netMargin.toFixed(1) + '%' : '—'} | Operating Margin: ${fund.operatingMargin != null ? fund.operatingMargin.toFixed(1) + '%' : '—'} | Gross Margin: ${fund.grossMargin != null ? fund.grossMargin.toFixed(1) + '%' : '—'}
  Debt/Equity:     ${fund.debtToEquity != null ? fund.debtToEquity.toFixed(2) : '—'}
  FCF:             ${fund.fcf != null ? fmtB(fund.fcf) : '—'} | FCF Yield: ${fcfYield}
  EPS Surprise:    ${fund.earningsSurprise != null ? (fund.earningsSurprise > 0 ? '+' : '') + fund.earningsSurprise.toFixed(1) + '%' + (fund.earningsSurpriseQuarter ? ' (' + fund.earningsSurpriseQuarter + ')' : '') : '—'}

АНАЛИТИКИ (консенсус):
  Price Target:    Mean ${fund.analystTargetMean != null ? '$' + fund.analystTargetMean.toFixed(1) : '—'} | High ${fund.analystTargetHigh != null ? '$' + fund.analystTargetHigh.toFixed(1) : '—'} | Low ${fund.analystTargetLow != null ? '$' + fund.analystTargetLow.toFixed(1) : '—'}
  Recommendations: Buy ${fund.analystBuy} | Hold ${fund.analystHold} | Sell ${fund.analystSell}

ТЕХНИЧЕСКИЙ АНАЛИЗ:
  Цена:            $${price.price.toFixed(2)}
  MA20:            $${price.ma20.toFixed(2)} | MA50: $${price.ma50.toFixed(2)} | MA200: $${price.ma200.toFixed(2)}
  RSI (14):        ${price.rsi.toFixed(0)}
  ATR (14):        $${price.atr.toFixed(2)}
  Volume ratio:    ${price.volumeRatio.toFixed(2)}x (vs 20d avg)
  RS vs SPX:       ${price.rsVsSpx.toFixed(2)}x (20d) ${price.rsVsSpx >= 1 ? '↑ обгоняет рынок' : '↓ отстаёт от рынка'}
  RS vs Sector:    ${price.rsVsSector.toFixed(2)}x ${price.rsVsSector >= 1 ? '↑ лидер сектора' : '↓ отстаёт от сектора'}
  RS Slope:        ${price.rsVsSpxSlope > 0 ? '+' : ''}${price.rsVsSpxSlope.toFixed(3)} (RS-линия ${price.rsVsSpxSlope > 0 ? 'растёт' : 'падает'})
  MA20 Slope:      ${price.ma20Slope.toFixed(2)}% (5d) ${price.ma20Slope > 0 ? '↑' : '↓'}
  Uptrend (ADX):   ${price.isUptrend ? 'Да' : 'Нет'}
  Breakout conf.:  ${price.breakoutConfirmed ? 'Да (2 close выше уровня)' : 'Нет'}

РИСК-МЕНЕДЖМЕНТ:
  Stop Loss:       $${signal.stopLoss.toFixed(2)} (−${((signal.price - signal.stopLoss) / signal.price * 100).toFixed(1)}%)
  Take Profit:     $${signal.takeProfit.toFixed(2)} (+${((signal.takeProfit - signal.price) / signal.price * 100).toFixed(1)}%)
  R/R:             ${signal.riskRewardRatio.toFixed(1)}x
  ${signal.earningsDate ? `⚠ Ближайший отчёт: ${signal.earningsDate}` : 'Отчёт: нет в ближайшие 7 дней'}

МАКРО (рыночный режим):
  Режим:           ${macro.riskOn ? 'RISK ON ✓' : 'RISK OFF ✗'}
  VIX:             ${macro.vix.toFixed(1)}
  SPX vs MA200:    ${macro.spxAboveMa200 ? 'выше ✓' : 'ниже ✗'} (SPX ${macro.spxPrice > 0 ? macro.spxPrice.toFixed(0) : '—'} / MA200 ${macro.spxMa200 > 0 ? macro.spxMa200.toFixed(0) : '—'})
  HYG vs MA50:     ${macro.hygAboveMa50 ? 'выше ✓ (кредитный рынок спокоен)' : 'ниже ✗ (кредитный стресс)'}
  Fed Rate:        ${macro.fedRate.toFixed(2)}% (изм. за 3м: ${macro.fedRateChange >= 0 ? '+' : ''}${macro.fedRateChange.toFixed(2)}%)
  10Y Treasury:    ${macro.treasury10y.toFixed(2)}% (изм. за 3м: ${macro.treasury10yChange >= 0 ? '+' : ''}${macro.treasury10yChange.toFixed(2)}%)

---`;
}

export function buildPrompt(
  fund: FundamentalData,
  price: PriceData,
  signal: Signal,
  macro: MacroState,
): string {
  return `${buildSystemPrompt()}\n\n${buildDataBlock(fund, price, signal, macro)}`;
}

function parseVerdict(text: string): { verdict: AiVerdict; analysis: string } {
  const lines = text.split('\n');
  const get = (key: string) => {
    const line = lines.find((l) => l.startsWith(`${key}:`));
    return line ? line.slice(key.length + 1).trim() : '';
  };

  const rawVerdict  = get('VERDICT').toUpperCase();
  const rawConf     = get('CONFIDENCE').toUpperCase();
  const rawFv       = get('FAIR_VALUE');
  const shortReason = get('SHORT_REASON');

  const verdict: AiVerdict = {
    verdict:     (['BUY', 'WATCH', 'AVOID'].includes(rawVerdict) ? rawVerdict : 'WATCH') as AiVerdict['verdict'],
    confidence:  (['HIGH', 'MEDIUM', 'LOW'].includes(rawConf)    ? rawConf    : 'MEDIUM') as AiVerdict['confidence'],
    fairValue:   rawFv && rawFv !== 'N/A' ? rawFv : null,
    shortReason: shortReason || '—',
  };

  const sepIdx = text.indexOf('\n---');
  let analysis = sepIdx !== -1 ? text.slice(sepIdx + 4).trimStart() : text;

  // Remove all echoed verdict block lines (AI sometimes repeats them in the body)
  analysis = analysis
    .replace(/^VERDICT:.*\r?\n?/gm, '')
    .replace(/^CONFIDENCE:.*\r?\n?/gm, '')
    .replace(/^FAIR_VALUE:.*\r?\n?/gm, '')
    .replace(/^SHORT_REASON:.*\r?\n?/gm, '')
    .replace(/^---\s*\r?\n?/gm, '')
    .trimStart();

  return { verdict, analysis };
}

async function callLlm(
  url: string,
  model: string,
  apiKey: string,
  userMessage: string,
  systemMessage?: string,
): Promise<string> {
  const messages: { role: string; content: string }[] = [];
  if (systemMessage) messages.push({ role: 'system', content: systemMessage });
  messages.push({ role: 'user', content: userMessage });

  const res = await axios.post(
    url,
    { model, messages, temperature: 0.4, max_tokens: 4096 },
    {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 90_000,
    },
  );
  return res.data?.choices?.[0]?.message?.content ?? 'Нет ответа от AI';
}

// Per-ticker cache (TTL 30 min)
const aiCache = new Map<string, {
  verdict: AiVerdict;
  analysis: string;
  generatedAt: string;
  provider: string;
  expiresAt: number;
}>();
const AI_CACHE_TTL = 30 * 60 * 1000;

// Whether Grok quota is known to be exhausted (reset on process restart)
let grokQuotaExhausted = false;

export async function getAiAnalysis(
  fund: FundamentalData,
  price: PriceData,
  signal: Signal,
  macro: MacroState,
): Promise<{ verdict: AiVerdict; analysis: string; generatedAt: string; cached: boolean; provider: string }> {
  const cached = aiCache.get(fund.ticker);
  if (cached && Date.now() < cached.expiresAt) {
    return { verdict: cached.verdict, analysis: cached.analysis, generatedAt: cached.generatedAt, cached: true, provider: cached.provider };
  }

  const systemPrompt = buildSystemPrompt();
  const dataBlock    = buildDataBlock(fund, price, signal, macro);
  let text: string;
  let provider: string;

  // Try Grok first (unless quota already known exhausted)
  if (config.grokApiKey && !grokQuotaExhausted) {
    try {
      text = await callLlm(GROK_URL, GROK_MODEL, config.grokApiKey, dataBlock, systemPrompt);
      provider = 'Grok 3 Mini';
    } catch (err: any) {
      const status = err.response?.status;
      const isTimeout = err.code === 'ECONNABORTED' || err.message?.includes('timeout');
      if (status === 429 || status === 402 || status === 403) {
        console.warn(`[ai] Grok quota exhausted (${status}), falling back to Groq`);
        grokQuotaExhausted = true;
        text = await callGroqFallback(dataBlock, systemPrompt);
        provider = 'Groq Llama 3.3';
      } else if (isTimeout) {
        console.warn('[ai] Grok timeout, falling back to Groq');
        text = await callGroqFallback(dataBlock, systemPrompt);
        provider = 'Groq Llama 3.3';
      } else {
        const msg = err.response?.data?.error?.message ?? err.message;
        throw new Error(`Grok API error ${status ?? '?'}: ${msg}`);
      }
    }
  } else {
    text = await callGroqFallback(dataBlock, systemPrompt);
    provider = 'Groq Llama 3.3';
  }

  const { verdict, analysis } = parseVerdict(text);
  const generatedAt = new Date().toISOString();

  aiCache.set(fund.ticker, { verdict, analysis, generatedAt, provider, expiresAt: Date.now() + AI_CACHE_TTL });
  return { verdict, analysis, generatedAt, cached: false, provider };
}

async function callGroqFallback(userMessage: string, systemMessage?: string): Promise<string> {
  if (!config.groqApiKey) {
    throw new Error('Both Grok and Groq API keys exhausted or not configured');
  }
  try {
    return await callLlm(GROQ_URL, GROQ_MODEL, config.groqApiKey, userMessage, systemMessage);
  } catch (err: any) {
    const msg = err.response?.data?.error?.message ?? err.message;
    throw new Error(`Groq fallback error: ${msg}`);
  }
}

// Returns only the data block (--- ДАННЫЕ --- section) — used by Copy Prompt button
export function getDataBlockForTicker(
  fund: FundamentalData,
  price: PriceData,
  signal: Signal,
  macro: MacroState,
): string {
  return buildDataBlock(fund, price, signal, macro);
}

// Returns the static system prompt template — used by "Copy System Prompt" / shown in UI
export function getSystemPromptTemplate(): string {
  return buildSystemPrompt();
}
