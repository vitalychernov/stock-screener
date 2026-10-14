import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { MacroBar } from '../components/MacroBar';
import { FilterBar } from '../components/FilterBar';
import { SignalTable } from '../components/SignalTable';
import { ScreenerPanel, applyScreenerFilters } from '../components/ScreenerPanel';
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
        setScreenerCount(applyScreenerFilters(s.signals).length);
        if (s.status === 'running') timer = setTimeout(load, 3000);
      } catch { /* label stays as is */ }
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [refreshing]);

  return (
    <div style={styles.page}>
      <style>{`.tabs-scroll::-webkit-scrollbar { display: none; }`}</style>
      <MacroBar macro={macro} lastRefresh={lastRefresh} onRefresh={refresh} loading={refreshing} notice={notice} />

      <div style={styles.tabs} className="tabs-scroll">
        <button
          style={{ ...styles.tab, ...(tab === 'watchlist' ? styles.tabActive : {}) }}
          onClick={() => setTab('watchlist')}
        >
          Watchlist
          <span style={styles.tabCount}>{signals.length}</span>
        </button>
        <button
          style={{ ...styles.tab, ...(tab === 'screener' ? styles.tabActiveScreener : {}) }}
          onClick={() => setTab('screener')}
        >
          Market Screener
          <span style={styles.tabCount}>{screenerCount}</span>
        </button>
        <button
          style={{ ...styles.tab, ...(tab === 'positions' ? styles.tabActivePositions : {}) }}
          onClick={() => setTab('positions')}
        >
          Positions
        </button>
      </div>

      {tab === 'watchlist' && (
        <>
          <FilterBar />
          <div style={styles.content}>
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
                  <strong style={{ color: '#e2e8f0' }}>{signals.length}</strong> signals found so far
                  {refreshTotal > 0 && (
                    <> from <strong style={{ color: '#e2e8f0' }}>{refreshTotal}</strong> candidates</>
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
  page: { minHeight: '100vh', background: '#0f0f1a', color: '#e2e8f0', overflowX: 'hidden' },
  tabs: {
    display: 'flex',
    gap: 2,
    padding: '0 12px',
    background: '#13131f',
    borderBottom: '1px solid #2d2d3d',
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
    color: '#666',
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
  tabActiveScreener: {
    color: '#7c3aed',
    borderBottomColor: '#7c3aed',
  },
  tabActivePositions: {
    color: '#10b981',
    borderBottomColor: '#10b981',
  },
  tabCount: {
    background: '#2d2d3d',
    color: '#888',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
  },
  tabBadge: {
    background: '#3b1d6e',
    color: '#a78bfa',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
    fontWeight: 700,
  },
  content: { padding: '16px 20px' },
  listHeader: { display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 12 },
  title: { margin: 0, fontSize: 18, fontWeight: 700, color: '#e2e8f0' },
  count: { fontSize: 13, color: '#888' },
  error: {
    background: '#3b0a0a', border: '1px solid #7f1d1d', color: '#fca5a5',
    padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13,
  },
  notice: {
    background: '#1e1e2e', border: '1px solid #2d2d3d', color: '#94a3b8',
    padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13,
  },
  loadingBox: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '14px 16px', background: '#1e1e2e', border: '1px solid #2d2d3d',
    borderRadius: 6, marginBottom: 12, color: '#94a3b8', fontSize: 13,
  },
  progressBox: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '10px 14px', background: '#1e1e2e', border: '1px solid #2d2d3d',
    borderRadius: 6, marginBottom: 12, color: '#94a3b8', fontSize: 13,
  },
  spinner: {
    width: 14, height: 14, borderRadius: '50%',
    border: '2px solid #3b82f6', borderTopColor: 'transparent',
    animation: 'spin 0.8s linear infinite', flexShrink: 0,
  },
};
