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
function fmtMoney(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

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

  // Compute per-row derived values
  const rows = positions.map((p) => {
    const totalCost = p.shares * p.entryPrice;
    const marketValue = p.currentPrice != null ? p.shares * p.currentPrice : null;
    const gainDollar = marketValue != null ? marketValue - totalCost : null;
    const gainPct = p.pnlPct;
    return { ...p, totalCost, marketValue, gainDollar, gainPct };
  });

  // Summary totals
  const totalCostAll = rows.reduce((s, r) => s + r.totalCost, 0);
  const totalMarketAll = rows.reduce((s, r) => s + (r.marketValue ?? r.totalCost), 0);
  const totalGainAll = totalMarketAll - totalCostAll;
  const totalGainPctAll = totalCostAll > 0 ? (totalGainAll / totalCostAll) * 100 : 0;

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
                <th style={styles.th}>#</th>
                <th style={styles.th}>Ticker</th>
                <th style={styles.th}>Date</th>
                <th style={styles.th}>Shares</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Cost/Share</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Current</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Total Cost</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Market Value</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Total Gain $</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Total Gain %</th>
                <th style={styles.th}>Stop</th>
                <th style={styles.th}>Target</th>
                <th style={styles.th}>Signal</th>
                <th style={styles.th}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const gainColor = p.gainDollar == null ? '#888' : p.gainDollar >= 0 ? '#86efac' : '#f87171';
                const hasExit = !!p.exitSignal;
                const entryDate = p.entryDate ? new Date(p.entryDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : '—';
                return (
                  <tr key={p.ticker} style={{ ...styles.row, background: hasExit ? '#1a1210' : undefined }}>
                    <td style={{ ...styles.td, color: '#555', fontSize: 12 }}>{i + 1}</td>
                    <td style={styles.td}>
                      <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{p.ticker}</div>
                    </td>
                    <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{entryDate}</td>
                    <td style={styles.td}>{p.shares}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>${fmt(p.entryPrice)}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>{p.currentPrice ? `$${fmt(p.currentPrice)}` : '—'}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>${fmtMoney(p.totalCost)}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>
                      {p.marketValue != null ? `$${fmtMoney(p.marketValue)}` : '—'}
                    </td>
                    <td style={{ ...styles.td, textAlign: 'right', color: gainColor, fontWeight: 600 }}>
                      {p.gainDollar != null ? `${p.gainDollar >= 0 ? '+' : ''}$${fmtMoney(p.gainDollar)}` : '—'}
                    </td>
                    <td style={{ ...styles.td, textAlign: 'right', color: gainColor, fontWeight: 600 }}>
                      {p.gainPct != null ? `${p.gainPct >= 0 ? '+' : ''}${fmt(p.gainPct)}%` : '—'}
                    </td>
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
            <tfoot>
              <tr style={styles.summaryRow}>
                <td colSpan={6} style={styles.summaryLabel}>
                  Summary: {positions.length} position{positions.length !== 1 ? 's' : ''}
                </td>
                <td style={{ ...styles.summaryCell, textAlign: 'right' }}>${fmtMoney(totalCostAll)}</td>
                <td style={{ ...styles.summaryCell, textAlign: 'right' }}>${fmtMoney(totalMarketAll)}</td>
                <td style={{
                  ...styles.summaryCell, textAlign: 'right', fontWeight: 700,
                  color: totalGainAll >= 0 ? '#86efac' : '#f87171',
                }}>
                  {totalGainAll >= 0 ? '+' : ''}${fmtMoney(totalGainAll)}
                </td>
                <td style={{
                  ...styles.summaryCell, textAlign: 'right', fontWeight: 700,
                  color: totalGainPctAll >= 0 ? '#86efac' : '#f87171',
                }}>
                  {totalGainPctAll >= 0 ? '+' : ''}{fmt(totalGainPctAll)}%
                </td>
                <td colSpan={4} />
              </tr>
            </tfoot>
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
  th: { padding: '8px 12px', textAlign: 'left', color: '#888', fontSize: 11, textTransform: 'uppercase', fontWeight: 600, whiteSpace: 'nowrap' },
  row: { borderBottom: '1px solid #1e1e2e' },
  td: { padding: '10px 12px', color: '#cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' },
  summaryRow: { borderTop: '2px solid #2d2d3d', background: '#161626' },
  summaryLabel: { padding: '10px 12px', color: '#888', fontSize: 12, fontWeight: 600 },
  summaryCell: { padding: '10px 12px', color: '#cbd5e1', fontSize: 13 },
  deleteBtn: { background: 'transparent', border: '1px solid #3d1515', color: '#f87171', borderRadius: 4, cursor: 'pointer', padding: '2px 7px', fontSize: 12 },
  empty: { padding: 40, color: '#555', textAlign: 'center' as const, fontSize: 14 },
};
