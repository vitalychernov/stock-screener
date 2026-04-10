import { useEffect, useState } from 'react';
import { PositionWithStatus, OpenPosition, ExitReason } from '../types';
import { fetchPositions, addPosition, deletePosition } from '../api/client';

const EXIT_COLOR: Record<ExitReason, string> = {
  TAKE_PROFIT:          '#22c55e',
  STOP_LOSS:            '#ef4444',
  MACRO_RISK_OFF:       '#f59e0b',
  STRUCTURAL_BREAKDOWN: '#f87171',
};

const EXIT_LABEL: Record<ExitReason, string> = {
  TAKE_PROFIT:          'Take Profit',
  STOP_LOSS:            'Stop Loss',
  MACRO_RISK_OFF:       'Risk OFF',
  STRUCTURAL_BREAKDOWN: 'Breakdown',
};

function fmt(n: number, d = 2) { return n.toFixed(d); }

export function PositionsPanel() {
  const [positions, setPositions] = useState<PositionWithStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ ticker: '', entryPrice: '', stopLoss: '', takeProfit: '', shares: '' });
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    fetchPositions()
      .then((d) => setPositions(d.positions))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async () => {
    setError(null);
    try {
      await addPosition({
        ticker:      form.ticker.toUpperCase(),
        entryPrice:  Number(form.entryPrice),
        stopLoss:    Number(form.stopLoss),
        takeProfit:  Number(form.takeProfit),
        shares:      Number(form.shares),
      } as OpenPosition);
      setForm({ ticker: '', entryPrice: '', stopLoss: '', takeProfit: '', shares: '' });
      setShowForm(false);
      load();
    } catch (e: any) { setError(e.message); }
  };

  const handleDelete = async (ticker: string) => {
    await deletePosition(ticker).catch(() => {});
    load();
  };

  const exits = positions.filter((p) => p.exitSignal);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Open Positions</h2>
          <p style={styles.subtitle}>Track entries and get exit alerts when conditions are met</p>
        </div>
        <button style={styles.addBtn} onClick={() => setShowForm(!showForm)}>
          {showForm ? 'Cancel' : '+ Add Position'}
        </button>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {/* Add form */}
      {showForm && (
        <div style={styles.form}>
          {(['ticker', 'entryPrice', 'shares', 'stopLoss', 'takeProfit'] as const).map((f) => (
            <div key={f} style={styles.formField}>
              <label style={styles.formLabel}>{f}</label>
              <input
                style={styles.input}
                placeholder={f === 'ticker' ? 'AAPL' : '0.00'}
                value={form[f]}
                onChange={(e) => setForm((prev) => ({ ...prev, [f]: e.target.value }))}
              />
            </div>
          ))}
          <button style={styles.submitBtn} onClick={handleAdd}>Add</button>
        </div>
      )}

      {/* Exit alerts */}
      {exits.length > 0 && (
        <div style={styles.alertsBox}>
          <div style={styles.alertsTitle}>⚠ Exit Alerts</div>
          {exits.map((p) => (
            <div key={p.ticker} style={{ ...styles.alert, borderLeftColor: EXIT_COLOR[p.exitSignal!.exitReason] }}>
              <span style={{ fontWeight: 700, color: '#e2e8f0' }}>{p.ticker}</span>
              <span style={{ ...styles.exitBadge, background: EXIT_COLOR[p.exitSignal!.exitReason] }}>
                {EXIT_LABEL[p.exitSignal!.exitReason]}
              </span>
              <span style={{ color: '#94a3b8', fontSize: 12 }}>{p.exitSignal!.recommendation}</span>
            </div>
          ))}
        </div>
      )}

      {/* Positions table */}
      {loading ? (
        <div style={styles.empty}>Loading...</div>
      ) : positions.length === 0 ? (
        <div style={styles.empty}>No open positions. Click <strong>+ Add Position</strong> to track an entry.</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.headerRow}>
                {['Ticker', 'Entry', 'Current', 'P&L %', 'Shares', 'Stop', 'Target', 'Exit Signal', ''].map((h) => (
                  <th key={h} style={styles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {positions.map((p) => {
                const pnlColor = !p.pnlPct ? '#888' : p.pnlPct > 0 ? '#86efac' : '#f87171';
                const hasExit = !!p.exitSignal;
                return (
                  <tr key={p.ticker} style={{ ...styles.row, background: hasExit ? '#1a1210' : undefined }}>
                    <td style={{ ...styles.td, fontWeight: 700, color: '#e2e8f0' }}>{p.ticker}</td>
                    <td style={styles.td}>${fmt(p.entryPrice)}</td>
                    <td style={styles.td}>{p.currentPrice ? `$${fmt(p.currentPrice)}` : '—'}</td>
                    <td style={{ ...styles.td, color: pnlColor, fontWeight: 600 }}>
                      {p.pnlPct != null ? `${p.pnlPct > 0 ? '+' : ''}${fmt(p.pnlPct)}%` : '—'}
                    </td>
                    <td style={styles.td}>{p.shares}</td>
                    <td style={{ ...styles.td, color: '#f87171' }}>${fmt(p.stopLoss)}</td>
                    <td style={{ ...styles.td, color: '#86efac' }}>${fmt(p.takeProfit)}</td>
                    <td style={styles.td}>
                      {p.exitSignal ? (
                        <span style={{ ...styles.exitBadge, background: EXIT_COLOR[p.exitSignal.exitReason] }}>
                          {EXIT_LABEL[p.exitSignal.exitReason]}
                        </span>
                      ) : <span style={{ color: '#555', fontSize: 12 }}>Holding</span>}
                    </td>
                    <td style={styles.td}>
                      <button onClick={() => handleDelete(p.ticker)} style={styles.deleteBtn}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { padding: '16px 20px' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap', gap: 12 },
  title: { margin: 0, fontSize: 18, fontWeight: 700, color: '#e2e8f0' },
  subtitle: { margin: '4px 0 0', fontSize: 12, color: '#666' },
  addBtn: { padding: '7px 16px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 },
  error: { background: '#3b0a0a', border: '1px solid #7f1d1d', color: '#fca5a5', padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13 },
  form: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', background: '#1e1e2e', border: '1px solid #2d2d3d', borderRadius: 8, padding: 14, marginBottom: 16 },
  formField: { display: 'flex', flexDirection: 'column', gap: 4 },
  formLabel: { fontSize: 11, color: '#888', textTransform: 'uppercase' },
  input: { background: '#0f0f1a', border: '1px solid #2d2d3d', color: '#e2e8f0', borderRadius: 4, padding: '5px 8px', fontSize: 13, width: 100 },
  submitBtn: { padding: '6px 16px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13 },
  alertsBox: { background: '#1a1410', border: '1px solid #92400e', borderRadius: 8, padding: 12, marginBottom: 16 },
  alertsTitle: { fontWeight: 700, color: '#fbbf24', fontSize: 13, marginBottom: 8 },
  alert: { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0 6px 10px', borderLeft: '3px solid', flexWrap: 'wrap' as const, marginBottom: 4 },
  exitBadge: { padding: '2px 8px', borderRadius: 3, fontSize: 11, fontWeight: 700, color: '#fff' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  headerRow: { borderBottom: '1px solid #2d2d3d' },
  th: { padding: '8px 12px', textAlign: 'left', color: '#888', fontSize: 11, textTransform: 'uppercase', fontWeight: 600 },
  row: { borderBottom: '1px solid #1e1e2e' },
  td: { padding: '10px 12px', color: '#cbd5e1', verticalAlign: 'middle' },
  deleteBtn: { background: 'transparent', border: '1px solid #3d1515', color: '#f87171', borderRadius: 4, cursor: 'pointer', padding: '2px 7px', fontSize: 12 },
  empty: { padding: 40, color: '#555', textAlign: 'center' as const, fontSize: 14 },
};
