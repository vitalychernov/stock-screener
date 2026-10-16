import { useEffect, useRef, useState } from 'react';
import { ScreenerState, Signal } from '../types';
import { fetchScreenerStatus } from '../api/client';
import { SignalTable, compareSignals } from './SignalTable';

// SKIP скрыт, не больше 5 на отрасль; BUY показываем всегда, остальные места заполняются по compareSignals
function applyScreenerFilters(signals: Signal[]): Signal[] {
  const bySector: Record<string, Signal[]> = {};
  for (const s of [...signals].sort(compareSignals)) {
    if (s.signal === 'SKIP') continue;
    const sector = s.sector || 'Other';
    if (!bySector[sector]) bySector[sector] = [];
    if (s.signal === 'BUY' || bySector[sector].length < 5) bySector[sector].push(s);
  }
  return Object.values(bySector).flat();
}

const POLL_INTERVAL_MS = 2000;

export function ScreenerPanel() {
  const [state, setState] = useState<ScreenerState | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  };

  const startPolling = () => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const s = await fetchScreenerStatus();
        setState(s);
        if (s.status !== 'running') stopPolling();
      } catch {
        stopPolling();
      }
    }, POLL_INTERVAL_MS);
  };

  useEffect(() => {
    fetchScreenerStatus().then((s) => {
      setState(s);
      if (s.status === 'running') startPolling();
    }).catch(() => {});
    return stopPolling;
  }, []);

  const isRunning = state?.status === 'running';
  const counts = { BUY: 0, HOLD: 0, SKIP: 0 };
  for (const sig of state?.signals ?? []) counts[sig.signal] += 1;

  return (
    <div style={styles.container} className="page-pad">
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Market Screener</h2>
          <p style={styles.subtitle} className="desktop-only">
            Сканирует все акции S&P 500. Оставляет те, что растут и находятся у поддержки или недавнего
            максимума, затем оценивает качество компании, динамику цены и состояние рынка.
            Обновляется каждый вечер после закрытия рынка.
          </p>
        </div>
      </div>

      {isRunning && (
        <div style={styles.progress}>
          <div style={styles.spinner} />
          <span>
            Scanning market... <strong style={{ color: 'var(--c-text)' }}>{state.signals.length}</strong> signals found so far
            {state.tickers.length > 0 && (
              <> from <strong style={{ color: 'var(--c-text)' }}>{state.tickers.length}</strong> candidates
              {state.totalAvailable !== null && (
                <span style={{ color: 'var(--c-text-dim)' }}> ({state.totalAvailable} in universe)</span>
              )}</>
            )}
          </span>
        </div>
      )}

      {state?.status === 'done' && (
        <div style={styles.meta}>
          <span>
            Found <strong style={{ color: 'var(--c-text)' }}>{state.signals.length}</strong> signals
            <span style={{ color: 'var(--c-green)', fontWeight: 700 }}> · BUY {counts.BUY}</span>
            <span style={{ color: 'var(--c-amber)', fontWeight: 700 }}> · HOLD {counts.HOLD}</span>
            <span style={{ color: 'var(--c-text-3)', fontWeight: 700 }}> · SKIP {counts.SKIP}</span>
          </span>
          {state.finishedAt && (
            <span style={{ color: 'var(--c-text-dim)' }}>
              Completed: {new Date(state.finishedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      )}

      {state?.status === 'error' && (
        <div style={styles.error}>{state.error}</div>
      )}

      {(state?.status === 'idle' || !state) && (
        <div style={styles.empty}>
          Market screener will run automatically after the watchlist finishes loading.
        </div>
      )}

      {(state?.signals?.length ?? 0) > 0 && (
        <SignalTable signals={applyScreenerFilters(state!.signals)} />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { padding: '16px 20px' },
  header: { marginBottom: 16 },
  title: { margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--c-text)' },
  subtitle: { margin: '4px 0 0', fontSize: 12, color: 'var(--c-text-dim)', maxWidth: 560 },
  progress: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '10px 14px', background: 'var(--c-bg-card)', border: '1px solid var(--c-line)',
    borderRadius: 6, marginBottom: 12, color: 'var(--c-text-3)', fontSize: 13,
  },
  spinner: {
    width: 14, height: 14, borderRadius: '50%',
    border: '2px solid #7c3aed', borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite', flexShrink: 0,
  },
  meta: {
    display: 'flex', gap: 20, fontSize: 14, color: 'var(--c-text-2)',
    marginBottom: 12, flexWrap: 'wrap' as const,
  },
  error: {
    background: 'var(--c-red-bg)', border: '1px solid var(--c-red-line)', color: 'var(--c-red-2)',
    padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13,
  },
  empty: {
    padding: '40px 20px', color: 'var(--c-text-faint)', textAlign: 'center' as const, fontSize: 14,
  },
};
