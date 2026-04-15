import { useState } from 'react';
import { MacroState } from '../types';

interface Props {
  macro: MacroState | null;
  lastRefresh: string | null;
  onRefresh: () => void;
  loading: boolean;
  notice?: string | null;
}

export function MacroBar({ macro, lastRefresh, onRefresh, loading, notice }: Props) {
  return (
    <div style={styles.bar}>
      <div style={styles.left}>
        <Hint text={macro?.riskOn
          ? 'Risk ON: VIX < 20, SPX выше MA200, ставки не растут, HYG выше MA50. Стратегия активна — сигналы BUY возможны.'
          : 'Risk OFF: один из фильтров не пройден (VIX ≥ 20, SPX ниже MA200, ставки растут или HYG < MA50). Новые позиции не открываются.'
        }>
          <span style={{ ...styles.badge, background: macro?.riskOn ? '#16a34a' : '#dc2626' }}>
            {macro?.riskOn ? 'RISK ON' : 'RISK OFF'}
          </span>
        </Hint>

        {macro && (
          <>
            <Hint text="Индекс страха рынка. Идеально: < 15 (спокойный рынок). 15–20 = умеренная тревога. > 20 = Risk OFF, стратегия переходит в режим ожидания.">
              <span style={styles.metric}>
                <span style={styles.label}>VIX</span>
                <span style={{ ...styles.value, color: macro.vix > 20 ? '#f87171' : '#86efac' }}>
                  {macro.vix.toFixed(1)}
                </span>
              </span>
            </Hint>

            {macro.spxPrice > 0 && (
              <Hint text="S&P 500 vs его 200-дневная скользящая средняя. SPX выше MA200 = бычий рынок, стратегия активна. Ниже MA200 = медвежий режим, новые входы заблокированы.">
                <span style={styles.metric}>
                  <span style={styles.label}>SPX / MA200</span>
                  <span style={{ ...styles.value, color: macro.spxAboveMa200 ? '#86efac' : '#f87171' }}>
                    {macro.spxPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    <span style={{ color: '#555', fontSize: 11, marginLeft: 3 }}>
                      / {macro.spxMa200.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </span>
                  </span>
                </span>
              </Hint>
            )}

            <Hint text="Ставка ФРС. Отслеживаем изменение за последние 3 месяца. Рост > +0.5% = Risk OFF (ужесточение давит на акции). Снижение = позитив для рынка.">
              <span style={styles.metric}>
                <span style={styles.label}>Fed Rate</span>
                <span style={styles.value}>
                  {macro.fedRate.toFixed(2)}%
                  <TrendArrow change={macro.fedRateChange} />
                </span>
              </span>
            </Hint>

            <Hint text="Доходность 10-летних облигаций США. Рост > +0.5% за 3 месяца = Risk OFF (конкуренция с акциями растёт, оценки падают). Снижение = позитив.">
              <span style={styles.metric}>
                <span style={styles.label}>10Y</span>
                <span style={styles.value}>
                  {macro.treasury10y.toFixed(2)}%
                  <TrendArrow change={macro.treasury10yChange} />
                </span>
              </span>
            </Hint>

            {macro.hygPrice > 0 && (
              <Hint text="HYG — ETF высокодоходных облигаций, прокси кредитного рынка. HYG выше MA50 = кредитный рынок спокоен, спреды не расширяются. HYG ниже MA50 = кредитный стресс — часто опережает VIX-сигнал на 1–2 недели. Risk OFF если HYG < MA50.">
                <span style={styles.metric}>
                  <span style={styles.label}>HYG / MA50</span>
                  <span style={{ ...styles.value, color: macro.hygAboveMa50 ? '#86efac' : '#f87171' }}>
                    {macro.hygPrice.toFixed(2)}
                    <span style={{ color: '#555', fontSize: 10, marginLeft: 3 }}>
                      / {macro.hygMa50.toFixed(2)}
                    </span>
                  </span>
                </span>
              </Hint>
            )}
          </>
        )}
      </div>

      <div style={styles.right}>
        {notice && <span style={styles.notice}>{notice}</span>}
        {lastRefresh && (
          <span style={styles.timestamp}>
            Updated: {new Date(lastRefresh).toLocaleString()}
          </span>
        )}
        <button onClick={onRefresh} style={styles.button}>
          {loading && <span style={styles.spinner} />}
          Refresh
        </button>
      </div>
    </div>
  );
}

// Обёртка с тултипом — показывает подсказку при наведении на children
function Hint({ text, children }: { text: string; children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  return (
    <span
      style={{ position: 'relative', cursor: 'default' }}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {children}
      {visible && (
        <div style={{
          position: 'absolute', top: '100%', left: 0,
          marginTop: 6, zIndex: 100,
          background: '#1e1e2e', border: '1px solid #2d2d4a',
          borderRadius: 6, padding: '8px 10px',
          width: 240, fontSize: 11, color: '#94a3b8',
          lineHeight: 1.5, whiteSpace: 'normal',
          boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          pointerEvents: 'none',
          textAlign: 'left',
        }}>
          {text}
        </div>
      )}
    </span>
  );
}

function TrendArrow({ change }: { change: number }) {
  if (Math.abs(change) < 0.05) return null;
  const up = change > 0;
  const sharp = Math.abs(change) > 0.5;
  return (
    <span style={{
      marginLeft: 3,
      fontSize: 10,
      color: up ? (sharp ? '#f87171' : '#fbbf24') : '#86efac',
    }}>
      {up ? '▲' : '▼'}{Math.abs(change).toFixed(2)}
    </span>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    background: '#1e1e2e',
    padding: '10px 20px',
    borderBottom: '1px solid #2d2d3d',
    flexWrap: 'wrap',
    gap: 8,
  },
  left:  { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  right: { display: 'flex', alignItems: 'center', gap: 12 },
  badge: {
    padding: '3px 10px',
    borderRadius: 4,
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: 1,
    color: '#fff',
  },
  metric: { display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.2 },
  label:  { fontSize: 10, color: '#888', textTransform: 'uppercase' },
  value:  { fontSize: 14, color: '#e2e8f0', fontWeight: 600 },
  timestamp: { fontSize: 11, color: '#666' },
  notice: { fontSize: 11, color: '#94a3b8' },
  button: {
    padding: '5px 14px',
    background: '#3b82f6',
    color: '#fff',
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  spinner: {
    width: 11,
    height: 11,
    borderRadius: '50%',
    border: '2px solid rgba(255,255,255,0.4)',
    borderTopColor: '#fff',
    animation: 'spin 0.8s linear infinite',
    flexShrink: 0,
  },
};
