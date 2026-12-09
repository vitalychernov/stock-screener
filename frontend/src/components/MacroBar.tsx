import { useState } from 'react';
import { MacroState } from '../types';
import { logout } from '../api/client';
import { isLoggedIn } from '../auth';
import { ThemeToggle } from './ThemeToggle';

interface Props {
  macro: MacroState | null;
  lastRefresh: string | null;
  onRefresh: () => void;
  loading: boolean;
  notice?: string | null;
}

export function MacroBar({ macro, lastRefresh, onRefresh, loading, notice }: Props) {
  return (
    <div style={styles.bar} className="macro-bar">
      <div style={styles.left} className="macro-left">
        {macro && (
          <>
            <Hint text="Индекс страха рынка. < 15 = спокойный рынок, идеально для входов. 15–20 = умеренная тревога, осторожность. > 20 = высокая волатильность, повышенный риск.">
              <span style={styles.metric}>
                <span style={styles.label}>VIX</span>
                <span style={{ ...styles.value, color: macro.vix > 20 ? 'var(--c-red)' : macro.vix > 15 ? 'var(--c-amber)' : 'var(--c-green)' }}>
                  {macro.vix.toFixed(1)}
                </span>
              </span>
            </Hint>

            {macro.spxPrice > 0 && (
              <Hint text="S&P 500 vs его 200-дневная скользящая средняя. SPX выше MA200 = бычий рынок, стратегия активна. Ниже MA200 = медвежий режим, новые входы заблокированы.">
                <span style={styles.metric}>
                  <span style={styles.label}>SPX / MA200</span>
                  <span style={{ ...styles.value, color: macro.spxAboveMa200 ? 'var(--c-green)' : 'var(--c-red)' }}>
                    {macro.spxPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    <span style={{ color: 'var(--c-text-dim)', fontSize: 12, fontWeight: 600, marginLeft: 3 }}>
                      / {macro.spxMa200.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </span>
                  </span>
                </span>
              </Hint>
            )}

            <Hint text="Ставка ФРС. Отслеживаем изменение за последние 3 месяца. Рост > +0.5% = ужесточение давит на оценки акций. Снижение = позитив для рынка.">
              <span style={styles.metric}>
                <span style={styles.label}>Fed Rate</span>
                <span style={styles.value}>
                  {macro.fedRate.toFixed(2)}%
                  <TrendArrow change={macro.fedRateChange} />
                </span>
              </span>
            </Hint>

            <span className="macro-10y" style={{ display: 'contents' }}>
              <Hint text="Доходность 10-летних облигаций США. Рост > +0.5% за 3 месяца = конкуренция с акциями растёт, оценки падают. Снижение = позитив для рынка.">
                <span style={styles.metric}>
                  <span style={styles.label}>10Y</span>
                  <span style={styles.value}>
                    {macro.treasury10y.toFixed(2)}%
                    <TrendArrow change={macro.treasury10yChange} />
                  </span>
                </span>
              </Hint>
            </span>

            {macro.hygPrice > 0 && (
              <Hint text="HYG — ETF высокодоходных облигаций, прокси кредитного рынка. Выше MA50 = кредитный рынок спокоен, спреды не расширяются. Ниже MA50 = кредитный стресс — часто опережает рост VIX на 1–2 недели.">
                <span style={styles.metric}>
                  <span style={styles.label}>HYG / MA50</span>
                  <span style={{ ...styles.value, color: macro.hygAboveMa50 ? 'var(--c-green)' : 'var(--c-red)' }}>
                    {macro.hygPrice.toFixed(2)}
                    <span style={{ color: 'var(--c-text-dim)', fontSize: 12, fontWeight: 600, marginLeft: 3 }}>
                      / {macro.hygMa50.toFixed(2)}
                    </span>
                  </span>
                </span>
              </Hint>
            )}
          </>
        )}
      </div>

      <div style={styles.right} className="macro-right">
        {notice && <span style={styles.notice}>{notice}</span>}
        {lastRefresh && (
          <span style={styles.timestamp} className="macro-updated">
            Updated: {new Date(lastRefresh).toLocaleString()}
          </span>
        )}
        <button onClick={onRefresh} style={styles.button} className="macro-btn">
          {loading && <span style={styles.spinner} />}
          Refresh
        </button>
        <ThemeToggle />
        <a href="/funnel" style={styles.logoutButton} className="macro-btn">Stats</a>
        <a href="/logs" style={styles.logoutButton} className="macro-btn">Logs</a>
        {isLoggedIn() ? (
          <button onClick={() => logout()} style={{ ...styles.logoutButton, ...styles.signOutButton }} className="macro-btn" title="Выйти">
            Sign out
          </button>
        ) : (
          <a href="/login" style={styles.logoutButton} className="macro-btn">Sign in</a>
        )}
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
          background: 'var(--c-bg-card)', border: '1px solid var(--c-line-menu)',
          borderRadius: 6, padding: '8px 10px',
          width: 240, fontSize: 11, color: 'var(--c-text-3)',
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
      fontSize: 11,
      color: up ? (sharp ? 'var(--c-red)' : 'var(--c-amber)') : 'var(--c-green)',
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
    background: 'var(--c-bg-card)',
    padding: '10px 20px',
    borderBottom: '1px solid var(--c-line)',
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
  label:  { fontSize: 11, color: 'var(--c-text-muted)', textTransform: 'uppercase', fontWeight: 600 },
  value:  { fontSize: 15, color: 'var(--c-text)', fontWeight: 700 },
  timestamp: { fontSize: 11, color: 'var(--c-text-dim)' },
  notice: { fontSize: 11, color: 'var(--c-text-3)' },
  signOutButton: {
    background: '#dc2626',
    color: '#fff',
    border: '1px solid #dc2626',
    fontWeight: 600,
  },
  logoutButton: {
    padding: '5px 12px',
    background: 'transparent',
    color: 'var(--c-text-3)',
    border: '1px solid var(--c-line-strong)',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 13,
    textDecoration: 'none',
  },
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
