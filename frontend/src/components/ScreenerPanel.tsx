import { useEffect, useRef, useState } from 'react';
import { ScreenerState } from '../types';
import { runScreener, fetchScreenerStatus } from '../api/client';
import { SignalTable } from './SignalTable';

const POLL_INTERVAL_MS = 2000;

export function ScreenerPanel() {
  const [state, setState] = useState<ScreenerState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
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
    fetchScreenerStatus().then(setState).catch(() => {});
    return stopPolling;
  }, []);

  const handleRun = async () => {
    setError(null);
    try {
      await runScreener();
      const s = await fetchScreenerStatus();
      setState(s);
      startPolling();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const isRunning = state?.status === 'running';

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Market Screener</h2>
          <p style={styles.subtitle}>
            Finviz pre-filters by P/E &lt; 20, P/B &lt; 3, ROE &gt; 10%, growth &gt; 0 →{' '}
            then our scoring pipeline ranks results
          </p>
        </div>
        <button
          onClick={handleRun}
          disabled={isRunning}
          style={{ ...styles.button, opacity: isRunning ? 0.6 : 1 }}
        >
          {isRunning ? 'Scanning...' : 'Run Screener'}
        </button>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {isRunning && (
        <div style={styles.progress}>
          <div style={styles.spinner} />
          <span>
            Scanning market... {state.signals.length} signals found so far
            {state.tickers.length > 0 && ` from ${state.tickers.length} candidates`}
          </span>
        </div>
      )}

      {state?.status === 'done' && (
        <div style={styles.meta}>
          <span>
            Found <strong style={{ color: '#e2e8f0' }}>{state.signals.length}</strong> signals
            from <strong style={{ color: '#e2e8f0' }}>{state.tickers.length}</strong> Finviz candidates
          </span>
          {state.finishedAt && (
            <span style={{ color: '#666' }}>
              Completed: {new Date(state.finishedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      )}

      {state?.status === 'error' && (
        <div style={styles.error}>{state.error}</div>
      )}

      {state?.status === 'idle' && !isRunning && (
        <div style={styles.empty}>
          Click <strong>Run Screener</strong> to scan the market via Finviz
          and find new opportunities outside the watchlist.
        </div>
      )}

      {(state?.signals?.length ?? 0) > 0 && (
        <SignalTable signals={state!.signals} />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { padding: '16px 20px' },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
    flexWrap: 'wrap',
    gap: 12,
  },
  title: { margin: 0, fontSize: 18, fontWeight: 700, color: '#e2e8f0' },
  subtitle: { margin: '4px 0 0', fontSize: 12, color: '#666', maxWidth: 500 },
  button: {
    padding: '8px 18px',
    background: '#7c3aed',
    color: '#fff',
    border: 'none',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: 'nowrap' as const,
  },
  progress: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 14px',
    background: '#1e1e2e',
    border: '1px solid #2d2d3d',
    borderRadius: 6,
    marginBottom: 12,
    color: '#94a3b8',
    fontSize: 13,
  },
  spinner: {
    width: 14,
    height: 14,
    borderRadius: '50%',
    border: '2px solid #7c3aed',
    borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite',
  },
  meta: {
    display: 'flex',
    gap: 20,
    fontSize: 13,
    color: '#888',
    marginBottom: 12,
    flexWrap: 'wrap' as const,
  },
  error: {
    background: '#3b0a0a',
    border: '1px solid #7f1d1d',
    color: '#fca5a5',
    padding: '10px 14px',
    borderRadius: 6,
    marginBottom: 12,
    fontSize: 13,
  },
  empty: {
    padding: '40px 20px',
    color: '#555',
    textAlign: 'center' as const,
    fontSize: 14,
  },
};
