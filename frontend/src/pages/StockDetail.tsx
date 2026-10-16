import { useEffect, useState } from 'react';
import { ThemeToggle } from '../components/ThemeToggle';
import { useParams, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { fetchStock, fetchAiAnalysis, fetchAiPrompt, fetchAiSystemPrompt } from '../api/client';
import { AiVerdict, StockDetail as StockDetailType, SignalType } from '../types';
import { ScoreBreakdown } from '../components/ScoreBreakdown';

const SIGNAL_COLOR: Record<SignalType, string> = {
  BUY: '#16a34a',
  HOLD: '#ca8a04',
  SKIP: '#6b7280',
};

const VERDICT_COLOR: Record<AiVerdict['verdict'], string> = {
  BUY:   '#16a34a',
  WATCH: '#ca8a04',
  AVOID: '#dc2626',
};

const CONFIDENCE_COLOR: Record<AiVerdict['confidence'], string> = {
  HIGH:   'var(--c-green)',
  MEDIUM: 'var(--c-amber-3)',
  LOW:    'var(--c-red)',
};

function fmt(n: number | null | undefined, decimals = 2): string {
  if (n == null) return '—';
  return n.toFixed(decimals);
}

function fmtB(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n}`;
}

// Inject spinner keyframes once
if (typeof document !== 'undefined' && !document.getElementById('ai-spinner-style')) {
  const s = document.createElement('style');
  s.id = 'ai-spinner-style';
  s.textContent = '@keyframes spin { to { transform: rotate(360deg); } }';
  document.head.appendChild(s);
}

export function StockDetail() {
  const { ticker } = useParams<{ ticker: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<StockDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // AI analysis — loaded only on demand
  const [aiVerdict, setAiVerdict] = useState<AiVerdict | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiGeneratedAt, setAiGeneratedAt] = useState<string | null>(null);
  const [aiCached, setAiCached] = useState(false);
  const [aiProvider, setAiProvider] = useState<string>('');
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied'>('idle');
  const [copySysState, setCopySysState] = useState<'idle' | 'copying' | 'copied'>('idle');

  const handleCopyPrompt = async () => {
    if (!ticker) return;
    setCopyState('copying');
    try {
      const prompt = await fetchAiPrompt(ticker);
      await navigator.clipboard.writeText(prompt);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 2500);
    } catch {
      setCopyState('idle');
    }
  };

  const handleCopySystemPrompt = async () => {
    setCopySysState('copying');
    try {
      const prompt = await fetchAiSystemPrompt();
      await navigator.clipboard.writeText(prompt);
      setCopySysState('copied');
      setTimeout(() => setCopySysState('idle'), 2500);
    } catch {
      setCopySysState('idle');
    }
  };

  const handleAiAnalysis = async () => {
    if (!ticker) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await fetchAiAnalysis(ticker);
      setAiVerdict(result.verdict);
      setAiAnalysis(result.analysis);
      setAiGeneratedAt(result.generatedAt);
      setAiCached(result.cached);
      setAiProvider(result.provider ?? '');
    } catch (e: any) {
      setAiError(e.message);
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (!ticker) return;
    setLoading(true);
    fetchStock(ticker)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [ticker]);

  if (loading) {
    return <div style={{ ...styles.page, padding: 40, color: 'var(--c-text-dim)' }}>Loading...</div>;
  }

  if (error || !data) {
    return (
      <div style={styles.page}>
        <div style={{ padding: 40, color: 'var(--c-red)' }}>Error: {error ?? 'Not found'}</div>
      </div>
    );
  }

  const { fundamental: fund, price, signal } = data;

  return (
    <div style={styles.page}>
      <div style={styles.topBar}>
        <button onClick={() => navigate(-1)} style={styles.back}>
          ← Back
        </button>
        <div>
          <span style={styles.ticker}>{ticker}</span>
          {fund && (
            <span style={{ color: 'var(--c-text-muted)', fontSize: 14, marginLeft: 8 }}>
              {fund.companyName} · {fund.sector}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ThemeToggle />
          {signal && (
            <span style={{ ...styles.badge, background: SIGNAL_COLOR[signal.signal] }}>
              {signal.signal}
              {signal.entryType ? ` · ${{ PULLBACK: 'Откат', BREAKOUT: 'Пробой', RECOVERY: 'Отскок' }[signal.entryType]}` : ''}
            </span>
          )}
          {aiVerdict && (
            <span style={{ ...styles.badge, background: VERDICT_COLOR[aiVerdict.verdict], opacity: 0.9 }}>
              AI: {aiVerdict.verdict}
              <span style={{ marginLeft: 6, fontSize: 11, color: CONFIDENCE_COLOR[aiVerdict.confidence] }}>
                {aiVerdict.confidence}
              </span>
            </span>
          )}
        </div>
      </div>

      <div style={styles.grid}>
        {/* Score */}
        {signal && (
          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Score Breakdown</h3>
            <ScoreBreakdown score={signal.score} />
            {signal.waitFor && (
              <div style={{
                margin: '12px 0 0',
                padding: '8px 12px',
                background: 'var(--c-amber-bg)',
                border: '1px solid var(--c-amber-line)',
                borderRadius: 5,
                color: 'var(--c-amber)',
                fontSize: 12,
                lineHeight: 1.5,
              }}>
                ⏳ <strong>Wait for:</strong> {signal.waitFor}
              </div>
            )}
            <div style={{ marginTop: 12 }}>
              <h4 style={{ ...styles.cardTitle, marginBottom: 6 }}>Signal Reasons</h4>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--c-text-3)', fontSize: 13 }}>
                {signal.reasons.map((r, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Position Sizing */}
        {signal && signal.signal === 'BUY' && (
          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Position Sizing</h3>
            <p style={{ margin: '0 0 10px', fontSize: 11, color: 'var(--c-text-faint)' }}>
              Based on $10,000 portfolio · 1% risk per trade
            </p>
            <table style={styles.infoTable}>
              <tbody>
                <InfoRow label="Shares to buy" value={String(signal.positionSize.shares)} />
                <InfoRow label="Position value" value={`$${signal.positionSize.dollarAmount.toLocaleString()}`} />
                <InfoRow label="Max loss" value={`$${signal.positionSize.riskAmount.toFixed(2)}`} valueColor="var(--c-red)" />
                <InfoRow label="Portfolio risk" value={`${signal.positionSize.portfolioRiskPct.toFixed(2)}%`} />
              </tbody>
            </table>
            <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--c-text-faint)' }}>
              To adjust for your portfolio: multiply shares by (your portfolio / $10,000)
            </p>
          </div>
        )}

        {/* Fundamentals */}
        {fund && (
          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Fundamentals</h3>
            <table style={styles.infoTable}>
              <tbody>
                <InfoRow label="Market Cap" value={fmtB(fund.marketCap)} hint="Рыночная капитализация. В стратегии минимум $1B — отсекает неликвидные компании." />
                {fund.cash != null && <InfoRow label="Cash" value={fmtB(fund.cash)} hint="Денежные средства на балансе. Чем больше кэш относительно капитализации — тем лучше запас прочности." />}
                {fund.beta != null && <InfoRow label="Beta" value={fmt(fund.beta)} valueColor={fund.beta > 1.5 ? 'var(--c-amber-2)' : undefined} hint="Волатильность акции относительно рынка. Идеально: 0.8–1.5. Выше 1.5 — повышенный риск." />}
                <InfoRow
                  label="P/E (TTM)"
                  value={fund.pe != null ? `${fmt(fund.pe)} (sector: ${fund.sectorPeMedian})` : '—'}
                  valueColor={fund.peBelowSectorMedian ? 'var(--c-green)' : undefined}
                  hint="Цена / прибыль за последние 12 месяцев. Идеально: ниже медианы сектора. Зелёный = дешевле сектора."
                />
                <InfoRow label="P/B" value={fmt(fund.pb)} hint="Цена / балансовая стоимость. Идеально: <3. Ниже 1 — акция торгуется ниже стоимости активов." />
                {fund.ps != null && <InfoRow label="P/S (TTM)" value={fmt(fund.ps)} valueColor={fund.ps < 2 ? 'var(--c-green)' : undefined} hint="Цена / выручка. Идеально для роста: <3. Ниже 1 — очень дёшево." />}
                <InfoRow label="ROE" value={fund.roe != null ? `${fmt(fund.roe)}%` : '—'} hint="Рентабельность собственного капитала. Идеально: >15%. Показывает насколько эффективно компания использует капитал акционеров." />
                {fund.roa != null && <InfoRow label="ROA" value={`${fmt(fund.roa)}%`} hint="Рентабельность активов. Идеально: >5%. Чем выше — тем эффективнее бизнес." />}
                <InfoRow label="Rev Growth (TTM)" value={fund.revenueGrowth != null ? `${fmt(fund.revenueGrowth)}%` : '—'} hint="Рост выручки за последние 12 месяцев год к году. Идеально: >10%. Минимум по фильтру: >5%." />
                {fund.revenueGrowthQoQ != null && (
                  <InfoRow label="Rev Growth (QoQ)" value={`${fmt(fund.revenueGrowthQoQ)}%`}
                    valueColor={fund.revenueGrowthQoQ > 0 ? 'var(--c-green)' : undefined}
                    hint="Рост выручки квартал к кварталу. Показывает ускорение или замедление роста — важнее TTM для оценки momentum." />
                )}
                {(fund.revenueGrowth3Y != null || fund.revenueGrowth5Y != null) && (
                  <InfoRow label="Rev CAGR 3Y/5Y"
                    value={`${fund.revenueGrowth3Y != null ? fmt(fund.revenueGrowth3Y) + '%' : '—'} / ${fund.revenueGrowth5Y != null ? fmt(fund.revenueGrowth5Y) + '%' : '—'}`}
                    hint="Среднегодовой рост выручки за 3 и 5 лет. Идеально: >10% — подтверждает устойчивость роста, а не разовый всплеск." />
                )}
                {(fund.epsGrowth3Y != null || fund.epsGrowth5Y != null) && (
                  <InfoRow label="EPS CAGR 3Y/5Y"
                    value={`${fund.epsGrowth3Y != null ? fmt(fund.epsGrowth3Y) + '%' : '—'} / ${fund.epsGrowth5Y != null ? fmt(fund.epsGrowth5Y) + '%' : '—'}`}
                    hint="Среднегодовой рост прибыли на акцию за 3 и 5 лет. Идеально: >15%. Рост EPS быстрее выручки = улучшение маржи." />
                )}
                <InfoRow label="Net Margin" value={fund.netMargin != null ? `${fmt(fund.netMargin)}%` : '—'}
                  valueColor={fund.netMargin != null && fund.netMargin > 0 ? 'var(--c-green)' : 'var(--c-red)'}
                  hint="Чистая прибыль / выручка. Минимум по фильтру: >20%. Чем выше — тем устойчивее бизнес к падению выручки." />
                {fund.operatingMargin != null && <InfoRow label="Operating Margin" value={`${fmt(fund.operatingMargin)}%`} hint="Операционная прибыль / выручка. Показывает эффективность основного бизнеса без учёта налогов и процентов. Идеально: >15%." />}
                <InfoRow label="Gross Margin" value={fund.grossMargin != null ? `${fmt(fund.grossMargin)}%` : '—'} hint="Валовая маржа = (выручка − себестоимость) / выручка. Идеально: >40%. Высокая маржа = сильное конкурентное преимущество." />
                <InfoRow label="Debt/Equity" value={fund.debtToEquity != null ? fmt(fund.debtToEquity) : '—'}
                  valueColor={fund.debtToEquity != null && fund.debtToEquity > 2 ? 'var(--c-red)' : undefined}
                  hint="Долг / собственный капитал. Идеально: <1. Выше 2 — высокая долговая нагрузка, риск при росте ставок." />
                <InfoRow label="Free Cash Flow" value={fund.fcf != null ? fmtB(fund.fcf) : '—'} hint="Свободный денежный поток = операционный CF − капзатраты. Должен быть положительным. Чем больше — тем больше возможностей для байбэков, дивидендов и роста." />
                <InfoRow
                  label="Avg Volume"
                  value={fund.avgVolume >= 1e6
                    ? `${(fund.avgVolume / 1e6).toFixed(1)}M`
                    : `${(fund.avgVolume / 1e3).toFixed(0)}K`}
                />
              </tbody>
            </table>
            {(fund.analystBuy + fund.analystHold + fund.analystSell > 0 || fund.analystTargetMean) && (
              <>
                <h4 style={{ ...styles.cardTitle, marginTop: 14, marginBottom: 8 }}>Analyst Consensus</h4>
                <table style={styles.infoTable}>
                  <tbody>
                    {fund.analystTargetMean != null && (
                      <InfoRow
                        label="Price Target"
                        value={`$${fmt(fund.analystTargetMean)} (${fund.analystTargetLow != null ? '$' + fmt(fund.analystTargetLow, 0) : '?'} – $${fund.analystTargetHigh != null ? fmt(fund.analystTargetHigh, 0) : '?'})`}
                        hint="Консенсус-прогноз цены аналитиков Уолл-стрит. Средняя / диапазон min–max. Апсайд >20% от текущей цены = бонус к скорингу."
                      />
                    )}
                    {fund.analystBuy + fund.analystHold + fund.analystSell > 0 && (
                      <InfoRow
                        label="Ratings"
                        value={`Buy ${fund.analystBuy} · Hold ${fund.analystHold} · Sell ${fund.analystSell}`}
                        valueColor={fund.analystBuy > fund.analystSell ? 'var(--c-green)' : 'var(--c-red)'}
                        hint="Количество рекомендаций аналитиков. Зелёный = Buy > Sell. Чем больше Buy — тем сильнее консенсус."
                      />
                    )}
                    {fund.earningsSurprise != null && (
                      <InfoRow
                        label={`EPS Surprise${fund.earningsSurpriseQuarter ? ` (${fund.earningsSurpriseQuarter})` : ''}`}
                        value={`${fund.earningsSurprise > 0 ? '+' : ''}${fmt(fund.earningsSurprise, 1)}%`}
                        valueColor={fund.earningsSurprise > 5 ? 'var(--c-green)' : fund.earningsSurprise > 0 ? 'var(--c-amber-3)' : 'var(--c-red)'}
                        hint="Насколько фактический EPS превысил (или не дотянул до) консенсус-прогноз аналитиков в последнем квартале. Beat > 10% = +5pts к скорингу, > 5% = +3pts, > 0% = +1pt."
                      />
                    )}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {/* Technical */}
        {price && signal && (
          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Technical Data</h3>
            <table style={styles.infoTable}>
              <tbody>
                <InfoRow label="Price" value={`$${fmt(price.price)}`} />
                <InfoRow label="MA20" value={`$${fmt(price.ma20)}`} hint="Скользящая средняя за 20 дней. Первая линия поддержки при откате. Цена у MA20 = потенциальная точка входа." />
                <InfoRow label="MA50" value={`$${fmt(price.ma50)}`} hint="Скользящая средняя за 50 дней. Более сильная поддержка. MA20 > MA50 = краткосрочный тренд вверх." />
                <InfoRow label="MA200" value={`$${fmt(price.ma200)}`} hint="Скользящая средняя за 200 дней. Долгосрочный тренд. Цена выше MA200 = бычья структура рынка." />
                <InfoRow label="RSI" value={fmt(price.rsi)} hint="Индекс относительной силы (14 дней). Идеально для входа: 40–65. Выше 70 — перекуплен, ниже 30 — перепродан." />
                <InfoRow label="ATR" value={`$${fmt(price.atr)}`} hint="Средний истинный диапазон за 14 дней. Мера волатильности в долларах. Используется для расчёта стопа и тейк-профита." />
                <InfoRow label="Volume Ratio" value={`${fmt(price.volumeRatio, 1)}x`} hint="Текущий объём / средний объём за 20 дней. При откате идеально: <1.2x (снижение давления). При пробое нужен: ≥2.0x." />
                <InfoRow label="RS vs SPX" value={`${fmt(price.rsVsSpx, 2)}x`} valueColor={price.rsVsSpx >= 1 ? 'var(--c-green)' : 'var(--c-red)'} hint="Относительная сила акции vs S&P 500 за 20 дней. Идеально: ≥1.0x — акция сильнее рынка. Для откатного входа достаточно ≥0.97x." />
                <InfoRow label="RS vs Sector" value={`${fmt(price.rsVsSector, 2)}x`} valueColor={price.rsVsSector >= 1 ? 'var(--c-green)' : 'var(--c-red)'} hint="Относительная сила акции vs ETF её сектора за 20 дней. ≥1.0x = лидер сектора. Лучшие входы — когда акция сильнее и рынка, и сектора." />
                <InfoRow label="MA20 Slope" value={`${fmt(price.ma20Slope, 2)}%`} valueColor={price.ma20Slope > 0 ? 'var(--c-green)' : 'var(--c-red)'} hint="Наклон MA20 за последние 5 дней в %. Положительный = тренд ещё растёт. Отрицательный = MA20 выравнивается или разворачивается вниз." />
                <InfoRow label="Uptrend (ADX)" value={price.isUptrend ? 'Yes' : 'No'} valueColor={price.isUptrend ? 'var(--c-green)' : 'var(--c-text-muted)'} hint="Подтверждение аптренда через ADX(14). Условия: MA20>MA50>MA200, наклон MA20>0, ADX>20. Без этого вход по откату не открывается." />
                <InfoRow label="Stop Loss" value={`$${fmt(signal.stopLoss)}`} valueColor="var(--c-red)" hint="Уровень выхода при неблагоприятном движении. Для отката — под последним swing low −0.5×ATR. Максимум: 2×ATR от входа." />
                <InfoRow label="Take Profit 1" value={`$${fmt(signal.takeProfit)}`} valueColor="var(--c-green)" hint="Первый целевой уровень — ближайшее сопротивление (high63d). Рекомендуется зафиксировать 50% позиции." />
                {signal.takeProfit2 && (
                  <InfoRow label="Take Profit 2" value={`$${fmt(signal.takeProfit2)}`} valueColor="var(--c-green-2)" hint="Расширенный таргет — 52-недельный максимум или measured move. Держать оставшуюся часть позиции." />
                )}
                <InfoRow label="Risk/Reward" value={`${fmt(signal.riskRewardRatio, 1)}x`} hint="Соотношение потенциальной прибыли к риску. Идеально: ≥2.0x. Означает: на каждый $1 риска — $2 потенциальной прибыли." />
                {signal.earningsDate && (
                  <InfoRow label="Next Earnings" value={signal.earningsDate} valueColor="var(--c-amber-2)" />
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* AI Analysis — full width, on-demand */}
        <div style={{ ...styles.card, gridColumn: '1 / -1' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <h3 style={styles.cardTitle}>
              AI Analysis · {aiProvider || 'Grok 3 Mini'}
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {aiGeneratedAt && (
                <span style={{ fontSize: 11, color: 'var(--c-text-faint)' }}>
                  {aiCached ? '⚡ cached · ' : ''}
                  {new Date(aiGeneratedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <button
                style={{ ...styles.copyBtn, opacity: copyState === 'copying' ? 0.6 : 1 }}
                onClick={handleCopyPrompt}
                disabled={copyState === 'copying'}
                title="Copy stock data block to clipboard — paste into Grok after setting system prompt"
              >
                {copyState === 'copied' ? '✓ Copied' : copyState === 'copying' ? '...' : '⎘ Copy Data'}
              </button>
              <button
                style={{ ...styles.aiBtn, opacity: aiLoading ? 0.6 : 1 }}
                onClick={handleAiAnalysis}
                disabled={aiLoading}
              >
                {aiLoading ? '⏳ Analyzing...' : aiAnalysis ? '↺ Refresh' : '✦ Get AI Analysis'}
              </button>
            </div>
          </div>

          {aiError && <div style={styles.aiError}>{aiError}</div>}

          {!aiAnalysis && !aiLoading && !aiError && (
            <div style={styles.aiPlaceholder}>
              Click <strong>✦ Get AI Analysis</strong> for automated analysis, or manually
              copy <strong>⎘ Copy Data</strong> and paste into Grok.
            </div>
          )}

          {aiLoading && (
            <div style={styles.aiLoading}>
              <div style={styles.aiSpinner} />
              Analyzing {ticker} with Grok 3 Mini... (~10–20 seconds)
            </div>
          )}

          {aiVerdict && (
            <div style={styles.verdictCard}>
              <div style={styles.verdictRow}>
                <div style={styles.verdictItem}>
                  <span style={styles.verdictLabel}>AI Verdict</span>
                  <span style={{ ...styles.verdictValue, color: VERDICT_COLOR[aiVerdict.verdict] }}>
                    {aiVerdict.verdict}
                  </span>
                </div>
                <div style={styles.verdictItem}>
                  <span style={styles.verdictLabel}>Confidence</span>
                  <span style={{ ...styles.verdictValue, color: CONFIDENCE_COLOR[aiVerdict.confidence] }}>
                    {aiVerdict.confidence}
                  </span>
                </div>
                {aiVerdict.fairValue && (
                  <div style={styles.verdictItem}>
                    <span style={styles.verdictLabel}>Fair Value</span>
                    <span style={{ ...styles.verdictValue, color: 'var(--c-text)' }}>{aiVerdict.fairValue}</span>
                  </div>
                )}
                {signal && (
                  <div style={styles.verdictItem}>
                    <span style={styles.verdictLabel}>Our Signal</span>
                    <span style={{ ...styles.verdictValue, color: SIGNAL_COLOR[signal.signal] }}>
                      {signal.signal} · {signal.score.total}/100
                    </span>
                  </div>
                )}
              </div>
              {aiVerdict.shortReason !== '—' && (
                <div style={styles.verdictReason}>{aiVerdict.shortReason}</div>
              )}
            </div>
          )}

          {aiAnalysis && (
            <div style={styles.aiContent}>
              <ReactMarkdown>{aiAnalysis}</ReactMarkdown>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value, valueColor, hint }: {
  label: string;
  value: string;
  valueColor?: string;
  hint?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <tr>
      <td style={{ padding: '5px 0', paddingRight: 16 }}>
        <span
          style={{
            position: 'relative',
            color: 'var(--c-text-muted)',
            fontSize: 13,
          }}
          onMouseEnter={() => hint && setVisible(true)}
          onMouseLeave={() => setVisible(false)}
        >
          {label}
          {visible && (
            <div style={{
              position: 'absolute', bottom: '100%', left: 0,
              marginBottom: 6, zIndex: 100,
              background: 'var(--c-bg-card)', border: '1px solid var(--c-line-menu)',
              borderRadius: 6, padding: '8px 10px',
              width: 230, fontSize: 11, color: 'var(--c-text-3)',
              lineHeight: 1.5, whiteSpace: 'normal',
              boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
              pointerEvents: 'none',
            }}>
              {hint}
            </div>
          )}
        </span>
      </td>
      <td style={{ padding: '5px 0', color: valueColor ?? 'var(--c-text)', fontWeight: 600, fontSize: 13 }}>
        {value}
      </td>
    </tr>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', background: 'var(--c-bg-page)', color: 'var(--c-text)' },
  topBar: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    padding: '14px 20px',
    background: 'var(--c-bg-card)',
    borderBottom: '1px solid var(--c-line)',
    flexWrap: 'wrap',
  },
  back: {
    background: 'transparent',
    border: '1px solid var(--c-line)',
    color: 'var(--c-text-3)',
    padding: '4px 12px',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: 13,
  },
  ticker: { fontSize: 22, fontWeight: 800, color: 'var(--c-text)' },
  badge: {
    padding: '4px 12px',
    borderRadius: 4,
    fontWeight: 700,
    fontSize: 13,
    color: '#fff',
    letterSpacing: 0.5,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
    gap: 16,
    padding: 20,
  },
  card: {
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line)',
    borderRadius: 8,
    padding: 16,
  },
  cardTitle: {
    margin: 0,
    marginBottom: 12,
    fontSize: 13,
    fontWeight: 600,
    color: 'var(--c-text-muted)',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  infoTable: { width: '100%', borderCollapse: 'collapse' },
  copyBtn: {
    background: 'transparent',
    border: '1px solid var(--c-line)',
    color: 'var(--c-text-3)',
    padding: '6px 12px',
    borderRadius: 5,
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
  },
  aiBtn: {
    background: '#6366f1',
    border: 'none',
    color: '#fff',
    padding: '6px 14px',
    borderRadius: 5,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
    letterSpacing: 0.3,
  },
  aiError: {
    color: 'var(--c-red)',
    fontSize: 13,
    padding: '8px 12px',
    background: 'var(--c-bg-hover)',
    borderRadius: 4,
    marginBottom: 8,
  },
  aiPlaceholder: {
    color: 'var(--c-text-faint)',
    fontSize: 13,
    lineHeight: 1.6,
    padding: '16px 0',
  },
  aiLoading: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    color: 'var(--c-text-3)',
    fontSize: 13,
    padding: '16px 0',
  },
  aiSpinner: {
    width: 16,
    height: 16,
    borderRadius: '50%',
    border: '2px solid #6366f1',
    borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite',
  },
  verdictCard: {
    background: 'var(--c-bg-panel)',
    border: '1px solid var(--c-line)',
    borderRadius: 6,
    padding: '14px 16px',
    marginBottom: 16,
  },
  verdictRow: {
    display: 'flex',
    gap: 32,
    flexWrap: 'wrap' as const,
    alignItems: 'flex-end',
  },
  verdictItem: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 4,
  },
  verdictLabel: {
    fontSize: 11,
    color: 'var(--c-text-faint)',
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
    fontWeight: 600,
  },
  verdictValue: {
    fontSize: 16,
    fontWeight: 800,
    letterSpacing: 0.5,
  },
  verdictReason: {
    marginTop: 10,
    fontSize: 13,
    color: 'var(--c-text-3)',
    lineHeight: 1.5,
    borderTop: '1px solid var(--c-line)',
    paddingTop: 10,
  },
  aiContent: {
    color: 'var(--c-text-2)',
    fontSize: 14,
    lineHeight: 1.7,
  },
};
