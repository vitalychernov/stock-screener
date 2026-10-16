import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { MacroBar } from '../components/MacroBar';
import { SignalTable } from '../components/SignalTable';
import { ScreenerPanel } from '../components/ScreenerPanel';
import { fetchScreenerStatus } from '../api/client';
import { PositionsPanel } from '../components/PositionsPanel';

type Tab = 'watchlist' | 'screener' | 'positions';
const VALID_TABS: Tab[] = ['watchlist', 'screener', 'positions'];

export function Dashboard() {
  const { macro, signals, lastRefresh, loading, refreshing, refreshTotal, refreshProcessed, error, notice, loadDashboard, refresh } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [screenerCount, setScreenerCount] = useState(0);
  const rawTab = searchParams.get('tab') ?? 'watchlist';
  const tab: Tab = VALID_TABS.includes(rawTab as Tab) ? (rawTab as Tab) : 'watchlist';

  function setTab(t: Tab) {
    setSearchParams(t === 'watchlist' ? {} : { tab: t }, { replace: true });
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  // Screener runs after the watchlist refresh: reload when a refresh ends, poll while it is running
  useEffect(() => {
    if (refreshing) return;
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const load = async () => {
      try {
        const s = await fetchScreenerStatus();
        if (cancelled) return;
        setScreenerCount(s.signals.length);
        if (s.status === 'running') timer = setTimeout(load, 3000);
      } catch { /* label stays as is */ }
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [refreshing]);

  return (
    <div style={styles.page}>
      <style>{`
        .tabs-scroll::-webkit-scrollbar { display: none; }
        /* Phones: the three tabs share the row, no horizontal scrolling */
        @media (max-width: 520px) {
          .tabs-scroll { padding: 0 !important; overflow-x: hidden !important; }
          .tab-btn { flex: 1 1 auto !important; flex-shrink: 1 !important; min-width: 0; justify-content: center; gap: 4px !important; padding: 10px 4px !important; font-size: 12px !important; }
          .tab-btn span { padding: 1px 5px !important; font-size: 10px !important; }
        }
      `}</style>
      <MacroBar macro={macro} lastRefresh={lastRefresh} onRefresh={refresh} loading={refreshing} notice={notice} />

      <div style={styles.tabs} className="tabs-scroll">
        <button
          className="tab-btn"
          style={{ ...styles.tab, ...(tab === 'watchlist' ? styles.tabActive : {}) }}
          onClick={() => setTab('watchlist')}
        >
          Watchlist
          <span style={styles.tabCount}>{signals.length}</span>
        </button>
        <button
          className="tab-btn"
          style={{ ...styles.tab, ...(tab === 'screener' ? styles.tabActive : {}) }}
          onClick={() => setTab('screener')}
        >
          Market Screener
          <span style={styles.tabCount}>{screenerCount}</span>
        </button>
        <button
          className="tab-btn"
          style={{ ...styles.tab, ...(tab === 'positions' ? styles.tabActive : {}) }}
          onClick={() => setTab('positions')}
        >
          Positions
        </button>
      </div>

      {tab === 'watchlist' && (
        <>
          <div style={styles.content} className="page-pad">
            <div style={styles.listHeader}>
              <h2 style={styles.title}>Signals</h2>
              <span style={styles.count}>
                {signals.length} stock{signals.length !== 1 ? 's' : ''}
              </span>
            </div>
            {error && <div style={styles.error}>Error: {error}</div>}
            {refreshing && (refreshTotal === 0 || refreshProcessed < refreshTotal) && (
              <div style={styles.progressBox}>
                <div style={styles.spinner} />
                <span>
                  Scanning watchlist...{' '}
                  <strong style={{ color: 'var(--c-text)' }}>{signals.length}</strong> signals found so far
                  {refreshTotal > 0 && (
                    <> from <strong style={{ color: 'var(--c-text)' }}>{refreshTotal}</strong> candidates</>
                  )}
                </span>
              </div>
            )}
            {(loading && !refreshing && signals.length === 0) ? (
              <div style={styles.loadingBox}>
                <div style={styles.spinner} />
                <span>Loading data...</span>
              </div>
            ) : (
              <SignalTable signals={signals} showAddTicker />
            )}
          </div>
        </>
      )}

      {tab === 'screener' && <ScreenerPanel />}
      {tab === 'positions' && <PositionsPanel />}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', background: 'var(--c-bg-page)', color: 'var(--c-text)', overflowX: 'hidden' },
  tabs: {
    display: 'flex',
    gap: 2,
    padding: '0 12px',
    background: 'var(--c-bg-panel)',
    borderBottom: '1px solid var(--c-line)',
    overflowX: 'auto',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
  },
  tab: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 14px',
    background: 'transparent',
    border: 'none',
    borderBottom: '2px solid transparent',
    color: 'var(--c-text-dim)',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
    transition: 'color 0.15s',
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  tabActive: {
    color: '#3b82f6',
    borderBottomColor: '#3b82f6',
  },
  tabCount: {
    background: 'var(--c-line)',
    color: 'var(--c-text-muted)',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
  },
  tabBadge: {
    background: 'var(--c-purple-bg)',
    color: 'var(--c-purple)',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
    fontWeight: 700,
  },
  content: { padding: '16px 20px' },
  listHeader: { display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 12 },
  title: { margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--c-text)' },
  count: { fontSize: 13, color: 'var(--c-text-muted)' },
  error: {
    background: 'var(--c-red-bg)', border: '1px solid var(--c-red-line)', color: 'var(--c-red-2)',
    padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13,
  },
  notice: {
    background: 'var(--c-bg-card)', border: '1px solid var(--c-line)', color: 'var(--c-text-3)',
    padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13,
  },
  loadingBox: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '14px 16px', background: 'var(--c-bg-card)', border: '1px solid var(--c-line)',
    borderRadius: 6, marginBottom: 12, color: 'var(--c-text-3)', fontSize: 13,
  },
  progressBox: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '10px 14px', background: 'var(--c-bg-card)', border: '1px solid var(--c-line)',
    borderRadius: 6, marginBottom: 12, color: 'var(--c-text-3)', fontSize: 13,
  },
  spinner: {
    width: 14, height: 14, borderRadius: '50%',
    border: '2px solid #3b82f6', borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite', flexShrink: 0,
  },
};
