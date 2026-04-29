import { useState, useEffect } from 'react';
import { fetchUniverse, addToUniverse, removeFromUniverse } from '../api/client';

export function UniverseManager() {
  const [tickers, setTickers] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) fetchUniverse().then(setTickers).catch(() => {});
  }, [open]);

  async function handleAdd() {
    const t = input.trim().toUpperCase();
    if (!t) return;
    if (tickers.includes(t)) { setInput(''); return; }
    setLoading(true);
    setError(null);
    try {
      await addToUniverse(t);
      setTickers(prev => [...prev, t].sort());
      setInput('');
    } catch {
      setError('Failed to add ticker');
    } finally {
      setLoading(false);
    }
  }

  async function handleRemove(ticker: string) {
    try {
      await removeFromUniverse(ticker);
      setTickers(prev => prev.filter(t => t !== ticker));
    } catch {
      setError('Failed to remove ticker');
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleAdd();
  }

  return (
    <div style={styles.wrapper}>
      <button style={styles.toggle} onClick={() => setOpen(o => !o)}>
        <span style={styles.toggleIcon}>{open ? '▾' : '▸'}</span>
        Manage Watchlist
        <span style={styles.badge}>{tickers.length || ''}</span>
      </button>

      {open && (
        <div style={styles.panel}>
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              value={input}
              onChange={e => setInput(e.target.value.toUpperCase())}
              onKeyDown={handleKeyDown}
              placeholder="Add ticker (e.g. AAPL)"
              maxLength={10}
            />
            <button style={styles.addBtn} onClick={handleAdd} disabled={loading}>
              + Add
            </button>
          </div>

          {error && <div style={styles.error}>{error}</div>}

          <div style={styles.chips}>
            {tickers.map(t => (
              <span key={t} style={styles.chip}>
                {t}
                <button style={styles.removeBtn} onClick={() => handleRemove(t)} title="Remove">×</button>
              </span>
            ))}
            {tickers.length === 0 && (
              <span style={{ color: '#555', fontSize: 12 }}>No tickers in watchlist</span>
            )}
          </div>

          <div style={styles.hint}>
            Changes take effect on the next Refresh
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    marginBottom: 12,
    border: '1px solid #2d2d3d',
    borderRadius: 6,
    overflow: 'hidden',
  },
  toggle: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    background: '#13131f',
    border: 'none',
    color: '#94a3b8',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    textAlign: 'left' as const,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
  },
  toggleIcon: { fontSize: 10, color: '#555' },
  badge: {
    marginLeft: 'auto',
    background: '#2d2d3d',
    color: '#666',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
  },
  panel: {
    padding: '12px 14px',
    background: '#0f0f1a',
    borderTop: '1px solid #2d2d3d',
  },
  inputRow: {
    display: 'flex',
    gap: 8,
    marginBottom: 10,
  },
  input: {
    flex: 1,
    background: '#1e1e2e',
    border: '1px solid #2d2d3d',
    borderRadius: 4,
    color: '#e2e8f0',
    padding: '6px 10px',
    fontSize: 13,
    fontWeight: 600,
    outline: 'none',
  },
  addBtn: {
    padding: '6px 14px',
    background: '#1e3a5f',
    border: '1px solid #2d4a7a',
    borderRadius: 4,
    color: '#60a5fa',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: 'nowrap' as const,
  },
  chips: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: 6,
    marginBottom: 8,
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    background: '#1e1e2e',
    border: '1px solid #2d2d3d',
    borderRadius: 4,
    padding: '3px 8px',
    fontSize: 12,
    fontWeight: 700,
    color: '#94a3b8',
  },
  removeBtn: {
    background: 'none',
    border: 'none',
    color: '#555',
    cursor: 'pointer',
    fontSize: 14,
    lineHeight: 1,
    padding: 0,
    fontWeight: 400,
  },
  error: {
    color: '#f87171',
    fontSize: 12,
    marginBottom: 8,
  },
  hint: {
    color: '#475569',
    fontSize: 11,
    marginTop: 4,
  },
};
