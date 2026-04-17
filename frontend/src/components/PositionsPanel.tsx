import { useEffect, useState } from 'react';
import { PositionWithStatus, OpenPosition, ExitReason } from '../types';
import { fetchPositions, addPosition, deletePosition, updatePositionStop, takePartialExit } from '../api/client';

const EXIT_COLOR: Record<ExitReason, string> = {
  TAKE_PROFIT:          '#22c55e',
  STOP_LOSS:            '#ef4444',
  MACRO_RISK_OFF:       '#f59e0b',
  STRUCTURAL_BREAKDOWN: '#f87171',
  TIME_EXIT:            '#a78bfa',
  RS_DECAY:             '#fb923c',
};

const EXIT_LABEL: Record<ExitReason, string> = {
  TAKE_PROFIT:          'Take Profit',
  STOP_LOSS:            'Stop Loss',
  MACRO_RISK_OFF:       'Risk OFF',
  STRUCTURAL_BREAKDOWN: 'Breakdown',
  TIME_EXIT:            'Time Exit',
  RS_DECAY:             'RS Decay',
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
  const [actionPending, setActionPending] = useState<string | null>(null); // ticker being actioned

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
        ticker:     form.ticker.toUpperCase(),
        entryPrice: Number(form.entryPrice),
        stopLoss:   Number(form.stopLoss),
        takeProfit: Number(form.takeProfit),
        shares:     Number(form.shares),
        entryAtr:   0,
      });
      setForm({ ticker: '', entryPrice: '', stopLoss: '', takeProfit: '', shares: '' });
      setShowForm(false);
      load();
    } catch (e: any) { setError(e.message); }
  };

  const handleDelete = async (ticker: string) => {
    await deletePosition(ticker).catch(() => {});
    load();
  };

  const handleRaiseStop = async (ticker: string, newStop: number) => {
    setActionPending(ticker);
    try {
      await updatePositionStop(ticker, newStop);
      load();
    } catch (e: any) { setError(e.message); }
    finally { setActionPending(null); }
  };

  const handleTakeHalf = async (ticker: string, currentPrice: number) => {
    if (!window.confirm(`Take 50% of ${ticker} at $${currentPrice.toFixed(2)} and move stop to breakeven?`)) return;
    setActionPending(ticker);
    try {
      await takePartialExit(ticker, currentPrice);
      load();
    } catch (e: any) { setError(e.message); }
    finally { setActionPending(null); }
  };

  const exits = positions.filter((p) => p.exitSignal);

  // Per-row derived values — use sharesRemaining for cost/value calculations
  const rows = positions.map((p) => {
    const shares      = p.sharesRemaining ?? p.shares;
    const totalCost   = shares * p.entryPrice;
    const marketValue = p.currentPrice != null ? shares * p.currentPrice : null;
    const gainDollar  = marketValue != null ? marketValue - totalCost : null;
    const gainPct     = p.pnlPct; // still based on price movement, not shares
    const hasPartial  = p.partialExits?.length > 0;
    return { ...p, sharesDisplay: shares, totalCost, marketValue, gainDollar, gainPct, hasPartial };
  });

  // Summary totals
  const totalCostAll   = rows.reduce((s, r) => s + r.totalCost, 0);
  const totalMarketAll = rows.reduce((s, r) => s + (r.marketValue ?? r.totalCost), 0);
  const totalGainAll   = totalMarketAll - totalCostAll;
  const totalGainPctAll = totalCostAll > 0 ? (totalGainAll / totalCostAll) * 100 : 0;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Open Positions</h2>
          <p style={styles.subtitle}>Track entries · Trailing stop advisor · Partial exit at +1R</p>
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
                <th style={styles.th}>R:R</th>
                <th style={styles.th}>Actions</th>
                <th style={styles.th}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const gainColor  = p.gainDollar == null ? '#888' : p.gainDollar >= 0 ? '#86efac' : '#f87171';
                const hasExit    = !!p.exitSignal;
                const entryDate  = p.entryDate
                  ? new Date(p.entryDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
                  : '—';
                const advisory   = p.advisory;
                const isPending  = actionPending === p.ticker;

                return (
                  <tr key={p.ticker} style={{ ...styles.row, background: hasExit ? '#1a1210' : undefined }}>
                    <td style={{ ...styles.td, color: '#555', fontSize: 12 }}>{i + 1}</td>

                    {/* Ticker */}
                    <td style={styles.td}>
                      <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{p.ticker}</div>
                      {p.hasPartial && (
                        <div style={styles.partialTag}>½ taken</div>
                      )}
                    </td>

                    <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{entryDate}</td>

                    {/* Shares: show remaining / original if partial */}
                    <td style={styles.td}>
                      {p.hasPartial
                        ? <span title={`${p.sharesDisplay} remaining of ${p.shares} original`}>
                            <span style={{ color: '#e2e8f0' }}>{p.sharesDisplay}</span>
                            <span style={{ color: '#555', fontSize: 11 }}>/{p.shares}</span>
                          </span>
                        : p.sharesDisplay
                      }
                    </td>

                    <td style={{ ...styles.td, textAlign: 'right' }}>${fmt(p.entryPrice)}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>
                      {p.currentPrice ? `$${fmt(p.currentPrice)}` : '—'}
                    </td>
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

                    {/* Stop column: current stop + trailing recommendation */}
                    <td style={styles.td}>
                      <div style={{ color: '#f87171' }}>${fmt(p.stopLoss)}</div>
                      {p.originalStop && p.originalStop !== p.stopLoss && (
                        <div style={styles.originalStop}>orig ${fmt(p.originalStop)}</div>
                      )}
                      {advisory?.recommendedStop && (
                        <button
                          style={{ ...styles.raiseBtn, opacity: isPending ? 0.5 : 1 }}
                          disabled={isPending}
                          onClick={() => handleRaiseStop(p.ticker, advisory.recommendedStop!)}
                          title={advisory.stopReason ?? ''}
                        >
                          ↑ ${fmt(advisory.recommendedStop)}
                        </button>
                      )}
                    </td>

                    <td style={{ ...styles.td, color: '#86efac' }}>
                      ${fmt(p.takeProfit)}
                      {p.takeProfit2 && <div style={{ color: '#4ade80', fontSize: 11, opacity: 0.7 }}>↑ ${fmt(p.takeProfit2)}</div>}
                    </td>

                    {/* R:R: dynamic — updates when stop or TP changes */}
                    {(() => {
                      const risk = p.entryPrice - p.stopLoss;
                      const reward = p.takeProfit - p.entryPrice;
                      const rr = risk > 0 ? reward / risk : 0;
                      const rrColor = rr >= 1.95 ? '#86efac' : rr >= 1.4 ? '#fbbf24' : '#f87171';
                      return (
                        <td style={{ ...styles.td, color: rrColor, fontSize: 12 }}>
                          {fmt(rr, 1)}x
                        </td>
                      );
                    })()}

                    {/* Actions: Take ½ button, exit badge */}
                    <td style={styles.td}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        {p.exitSignal ? (
                          <span style={{ ...styles.exitBadge, background: EXIT_COLOR[p.exitSignal.exitReason] }}>
                            {EXIT_LABEL[p.exitSignal.exitReason]}
                          </span>
                        ) : (
                          <span style={{ color: '#555', fontSize: 11 }}>Holding</span>
                        )}
                        {advisory?.partialAvailable && p.currentPrice && (
                          <button
                            style={{ ...styles.halfBtn, opacity: isPending ? 0.5 : 1 }}
                            disabled={isPending}
                            onClick={() => handleTakeHalf(p.ticker, p.currentPrice!)}
                            title={`Sell ${Math.floor((p.sharesRemaining ?? p.shares) / 2)} shares, move stop to breakeven`}
                          >
                            Take ½
                          </button>
                        )}
                      </div>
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

      {/* Partial exit history */}
      {rows.some((r) => r.hasPartial) && (
        <div style={styles.partialHistory}>
          <div style={styles.partialHistoryTitle}>Partial Exit History</div>
          {rows.filter((r) => r.hasPartial).map((r) =>
            r.partialExits.map((ex, j) => {
              const pnlPct = ((ex.price - r.entryPrice) / r.entryPrice) * 100;
              return (
                <div key={`${r.ticker}-${j}`} style={styles.partialHistoryRow}>
                  <span style={{ fontWeight: 700, color: '#e2e8f0', minWidth: 50 }}>{r.ticker}</span>
                  <span style={{ color: '#888' }}>
                    {new Date(ex.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                  <span style={{ color: '#94a3b8' }}>Sold {ex.shares} shares @ ${fmt(ex.price)}</span>
                  <span style={{ color: pnlPct >= 0 ? '#86efac' : '#f87171', fontWeight: 600 }}>
                    {pnlPct >= 0 ? '+' : ''}{fmt(pnlPct)}%
                  </span>
                  <span style={{ color: '#555', fontSize: 11 }}>
                    ${fmtMoney(ex.shares * ex.price)} proceeds
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container:  { padding: '16px 20px' },
  header:     { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap', gap: 12 },
  title:      { margin: 0, fontSize: 18, fontWeight: 700, color: '#e2e8f0' },
  subtitle:   { margin: '4px 0 0', fontSize: 12, color: '#666' },
  addBtn:     { padding: '7px 16px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 },
  error:      { background: '#3b0a0a', border: '1px solid #7f1d1d', color: '#fca5a5', padding: '10px 14px', borderRadius: 6, marginBottom: 12, fontSize: 13 },
  form:       { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', background: '#1e1e2e', border: '1px solid #2d2d3d', borderRadius: 8, padding: 14, marginBottom: 16 },
  formField:  { display: 'flex', flexDirection: 'column', gap: 4 },
  formLabel:  { fontSize: 11, color: '#888', textTransform: 'uppercase' },
  input:      { background: '#0f0f1a', border: '1px solid #2d2d3d', color: '#e2e8f0', borderRadius: 4, padding: '5px 8px', fontSize: 13, width: 100 },
  submitBtn:  { padding: '6px 16px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13 },
  alertsBox:  { background: '#1a1410', border: '1px solid #92400e', borderRadius: 8, padding: 12, marginBottom: 16 },
  alertsTitle: { fontWeight: 700, color: '#fbbf24', fontSize: 13, marginBottom: 8 },
  alert:      { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0 6px 10px', borderLeft: '3px solid', flexWrap: 'wrap' as const, marginBottom: 4 },
  exitBadge:  { padding: '2px 8px', borderRadius: 3, fontSize: 11, fontWeight: 700, color: '#fff' },
  table:      { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  headerRow:  { borderBottom: '1px solid #2d2d3d' },
  th:         { padding: '8px 12px', textAlign: 'left', color: '#888', fontSize: 11, textTransform: 'uppercase', fontWeight: 600, whiteSpace: 'nowrap' },
  row:        { borderBottom: '1px solid #1e1e2e' },
  td:         { padding: '10px 12px', color: '#cbd5e1', verticalAlign: 'top', whiteSpace: 'nowrap' },
  summaryRow: { borderTop: '2px solid #2d2d3d', background: '#161626' },
  summaryLabel: { padding: '10px 12px', color: '#888', fontSize: 12, fontWeight: 600 },
  summaryCell:  { padding: '10px 12px', color: '#cbd5e1', fontSize: 13 },
  deleteBtn:  { background: 'transparent', border: '1px solid #3d1515', color: '#f87171', borderRadius: 4, cursor: 'pointer', padding: '2px 7px', fontSize: 12 },
  empty:      { padding: 40, color: '#555', textAlign: 'center' as const, fontSize: 14 },
  // Trailing stop
  originalStop: { fontSize: 10, color: '#555', marginTop: 2 },
  raiseBtn:     { marginTop: 4, padding: '2px 7px', fontSize: 11, fontWeight: 700, background: '#1a2e1a', border: '1px solid #16a34a', color: '#86efac', borderRadius: 3, cursor: 'pointer', display: 'block' },
  // Partial exit
  halfBtn:       { padding: '2px 8px', fontSize: 11, fontWeight: 700, background: '#2a1e00', border: '1px solid #d97706', color: '#fbbf24', borderRadius: 3, cursor: 'pointer' },
  partialTag:    { fontSize: 10, color: '#d97706', marginTop: 2 },
  partialHistory: { marginTop: 20, background: '#111118', border: '1px solid #2d2d3d', borderRadius: 8, padding: 12 },
  partialHistoryTitle: { fontSize: 12, color: '#888', fontWeight: 600, textTransform: 'uppercase', marginBottom: 8 },
  partialHistoryRow: { display: 'flex', gap: 16, alignItems: 'center', padding: '4px 0', borderBottom: '1px solid #1e1e2e', fontSize: 12, flexWrap: 'wrap' as const },
};
