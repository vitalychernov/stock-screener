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
              <span style={{ color: 'var(--c-text-faint)', fontSize: 12 }}>No tickers in watchlist</span>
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
    border: '1px solid var(--c-line)',
    borderRadius: 6,
    overflow: 'hidden',
  },
  toggle: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    background: 'var(--c-bg-panel)',
    border: 'none',
    color: 'var(--c-text-3)',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    textAlign: 'left' as const,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
  },
  toggleIcon: { fontSize: 10, color: 'var(--c-text-faint)' },
  badge: {
    marginLeft: 'auto',
    background: 'var(--c-line)',
    color: 'var(--c-text-dim)',
    borderRadius: 10,
    padding: '1px 7px',
    fontSize: 11,
  },
  panel: {
    padding: '12px 14px',
    background: 'var(--c-bg-page)',
    borderTop: '1px solid var(--c-line)',
  },
  inputRow: {
    display: 'flex',
    gap: 8,
    marginBottom: 10,
  },
  input: {
    flex: 1,
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line)',
    borderRadius: 4,
    color: 'var(--c-text)',
    padding: '6px 10px',
    fontSize: 13,
    fontWeight: 600,
    outline: 'none',
  },
  addBtn: {
    padding: '6px 14px',
    background: 'var(--c-blue-bg)',
    border: '1px solid var(--c-blue-line)',
    borderRadius: 4,
    color: 'var(--c-blue)',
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
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line)',
    borderRadius: 4,
    padding: '3px 8px',
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--c-text-3)',
  },
  removeBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--c-text-faint)',
    cursor: 'pointer',
    fontSize: 14,
    lineHeight: 1,
    padding: 0,
    fontWeight: 400,
  },
  error: {
    color: 'var(--c-red)',
    fontSize: 12,
    marginBottom: 8,
  },
  hint: {
    color: 'var(--c-text-4)',
    fontSize: 11,
    marginTop: 4,
  },
};
