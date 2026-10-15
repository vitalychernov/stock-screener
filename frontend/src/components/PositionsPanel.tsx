import { useEffect, useState } from 'react';
import { PositionWithStatus, OpenPosition, ExitReason, ClosedTrade, PaperPortfolio } from '../types';
import {
  fetchPositions, addPosition, deletePosition,
  updatePositionStop, sellPosition, updatePosition, fetchTradeHistory, fetchPaperPortfolio,
} from '../api/client';

const EXIT_COLOR: Record<ExitReason, string> = {
  TAKE_PROFIT:          '#22c55e',
  STOP_LOSS:            '#ef4444',
  STRUCTURAL_BREAKDOWN: '#d97706',
  TIME_EXIT:            '#d97706',
};
const EXIT_LABEL: Record<ExitReason, string> = {
  TAKE_PROFIT:          'Take Profit',
  STOP_LOSS:            'Stop Loss',
  STRUCTURAL_BREAKDOWN: 'Trend Lost',
  TIME_EXIT:            'Dead Money',
};

function fmt(n: number, d = 2) { return n.toFixed(d); }
function fmtMoney(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}
function todayISO() { return new Date().toISOString().slice(0, 10); }

type RowAction =
  | { ticker: string; type: 'edit'; shares: string; entryPrice: string; stopLoss: string }
  | { ticker: string; type: 'sell'; price: string; date: string; notes: string };

export function PositionsPanel() {
  const [positions, setPositions]   = useState<PositionWithStatus[]>([]);
  const [trades, setTrades]         = useState<ClosedTrade[]>([]);
  const [portfolio, setPortfolio]   = useState<PaperPortfolio | null>(null);
  const [loading, setLoading]       = useState(true);
  const [showForm, setShowForm]     = useState(false);
  const [form, setForm]             = useState({ ticker: '', entryPrice: '', stopLoss: '', takeProfit: '', shares: '' });
  const [error, setError]           = useState<string | null>(null);
  const [actionPending, setActionPending] = useState<string | null>(null);
  const [rowAction, setRowAction]   = useState<RowAction | null>(null);
  const [openMenu, setOpenMenu]     = useState<string | null>(null);
  const [menuPos, setMenuPos]       = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openMenu]);

  const load = () => {
    setLoading(true);
    Promise.all([fetchPositions(), fetchTradeHistory(), fetchPaperPortfolio()])
      .then(([pos, hist, pf]) => { setPositions(pos.positions); setTrades(hist.trades); setPortfolio(pf); })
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
    try { await updatePositionStop(ticker, newStop); load(); }
    catch (e: any) { setError(e.message); }
    finally { setActionPending(null); }
  };

  const handleSaveEdit = async () => {
    if (!rowAction || rowAction.type !== 'edit') return;
    const { ticker, stopLoss, shares, entryPrice } = rowAction;
    setActionPending(ticker);
    try {
      await updatePosition(ticker, {
        stopLoss:   stopLoss   ? Number(stopLoss)   : undefined,
        shares:     shares     ? Number(shares)     : undefined,
        entryPrice: entryPrice ? Number(entryPrice) : undefined,
      });
      setRowAction(null);
      load();
    } catch (e: any) { setError(e.message); }
    finally { setActionPending(null); }
  };

  const handleConfirmSell = async () => {
    if (!rowAction || rowAction.type !== 'sell') return;
    const { ticker, price } = rowAction;
    if (!price || isNaN(Number(price))) { setError('Enter a valid price'); return; }
    setActionPending(ticker);
    try {
      await sellPosition(ticker, Number(price), rowAction.notes || undefined);
      setRowAction(null);
      load();
    } catch (e: any) { setError(e.message); }
    finally { setActionPending(null); }
  };

  const exits = positions.filter((p) => p.exitSignal);

  const rows = positions.map((p) => {
    const shares      = p.sharesRemaining ?? p.shares;
    const totalCost   = shares * p.entryPrice;
    const marketValue = p.currentPrice != null ? shares * p.currentPrice : null;
    const gainDollar  = marketValue != null ? marketValue - totalCost : null;
    return { ...p, sharesDisplay: shares, totalCost, marketValue, gainDollar };
  });

  const totalCostAll    = rows.reduce((s, r) => s + r.totalCost, 0);
  const totalMarketAll  = rows.reduce((s, r) => s + (r.marketValue ?? r.totalCost), 0);
  const totalGainAll    = totalMarketAll - totalCostAll;
  const totalGainPctAll = totalCostAll > 0 ? (totalGainAll / totalCostAll) * 100 : 0;
  const histPnlDollar   = trades.reduce((s, t) => s + t.pnlDollar, 0);
  const histPnlPct      = trades.length > 0 ? trades.reduce((s, t) => s + t.pnlPct, 0) / trades.length : 0;

  const COL_COUNT = 15;

  return (
    <div style={styles.container}>
      <style>{`
        .no-spinner::-webkit-outer-spin-button,
        .no-spinner::-webkit-inner-spin-button { -webkit-appearance: none !important; display: none !important; margin: 0; }
        .no-spinner { -moz-appearance: textfield !important; appearance: textfield !important; }
      `}</style>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Open Positions</h2>
          <p style={styles.subtitle}>Track entries · Trailing stop advisor · Sell to record history</p>
        </div>
        <button style={styles.addBtn} onClick={() => setShowForm(!showForm)}>
          {showForm ? 'Cancel' : '+ Add Position'}
        </button>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {portfolio?.enabled && (
        <div style={styles.portfolio}>
          <Stat label="Paper equity" value={`$${fmtMoney(portfolio.equity)}`} sub={`start $${fmtMoney(portfolio.capital)}`} />
          <Stat label="Cash" value={`$${fmtMoney(portfolio.cash)}`} />
          <Stat label="Invested" value={`$${fmtMoney(portfolio.invested)}`} />
          <Stat label="Realized" value={`${portfolio.realizedPnl >= 0 ? '+' : ''}$${fmtMoney(portfolio.realizedPnl)}`} color={portfolio.realizedPnl >= 0 ? '#86efac' : '#f87171'} />
          <Stat label="Unrealized" value={`${portfolio.unrealizedPnl >= 0 ? '+' : ''}$${fmtMoney(portfolio.unrealizedPnl)}`} color={portfolio.unrealizedPnl >= 0 ? '#86efac' : '#f87171'} />
          <Stat label="Open risk" value={`$${fmtMoney(portfolio.openRisk)}`} sub={`${fmt(portfolio.openRiskPct, 1)}% из ${portfolio.maxOpenRiskPct}% капитала`} />
          <Stat label="Positions" value={String(portfolio.positions)} />
          <Stat label="Win rate" value={portfolio.closedTrades > 0 ? `${Math.round((portfolio.wins / portfolio.closedTrades) * 100)}%` : '—'} sub={`${portfolio.closedTrades} closed`} />
        </div>
      )}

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
                <th style={{ ...styles.th, textAlign: 'right' }}>Gain $</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Gain %</th>
                <th style={styles.th}>Stop</th>
                <th style={styles.th}>Target</th>
                <th style={styles.th}>R:R</th>
                <th style={styles.th}>Status</th>
                <th style={{ ...styles.th, width: 36 }}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const gainColor = p.gainDollar == null ? '#888' : p.gainDollar >= 0 ? '#86efac' : '#f87171';
                const hasExit   = !!p.exitSignal;
                const advisory  = p.advisory;
                const isPending = actionPending === p.ticker;
                const isEditing = rowAction?.ticker === p.ticker && rowAction?.type === 'edit';
                const isSelling = rowAction?.ticker === p.ticker && rowAction?.type === 'sell';
                const menuOpen  = openMenu === p.ticker;

                return (
                  <>
                    {/* ── main data row ── */}
                    <tr
                      key={p.ticker}
                      style={{ ...styles.row, background: (isEditing || isSelling) ? '#16162a' : hasExit ? '#1a1210' : undefined }}
                    >
                      <td style={{ ...styles.td, color: '#555', fontSize: 12 }}>{i + 1}</td>
                      <td style={styles.td}>
                        <div style={{ fontWeight: 700, color: '#e2e8f0' }}>
                          {p.ticker}
                          {p.source === 'auto' && <span style={styles.autoBadge}>AUTO</span>}
                        </div>
                      </td>
                      <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{fmtDate(p.entryDate)}</td>
                      <td style={styles.td}>{p.sharesDisplay}</td>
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
                        {p.pnlPct != null ? `${p.pnlPct >= 0 ? '+' : ''}${fmt(p.pnlPct)}%` : '—'}
                      </td>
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
                          >↑ ${fmt(advisory.recommendedStop)}</button>
                        )}
                      </td>
                      <td style={{ ...styles.td, color: '#86efac' }}>
                        ${fmt(p.takeProfit)}
                        {p.takeProfit2 && <div style={{ color: '#4ade80', fontSize: 11, opacity: 0.7 }}>↑ ${fmt(p.takeProfit2)}</div>}
                      </td>
                      {(() => {
                        const rr      = (p.entryPrice - p.stopLoss) > 0 ? (p.takeProfit - p.entryPrice) / (p.entryPrice - p.stopLoss) : 0;
                        const rrColor = rr >= 1.95 ? '#86efac' : rr >= 1.4 ? '#fbbf24' : '#f87171';
                        return <td style={{ ...styles.td, color: rrColor, fontSize: 12 }}>{fmt(rr, 1)}x</td>;
                      })()}
                      <td style={styles.td}>
                        {hasExit ? (
                          <span style={{ ...styles.exitBadge, background: EXIT_COLOR[p.exitSignal!.exitReason] }}>
                            {EXIT_LABEL[p.exitSignal!.exitReason]}
                          </span>
                        ) : (
                          <span style={{ color: '#555', fontSize: 11 }}>Hold</span>
                        )}
                      </td>

                      {/* ··· menu */}
                      <td style={{ ...styles.td, position: 'relative', padding: '8px 6px' }}>
                        <button
                          style={styles.menuBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (menuOpen) { setOpenMenu(null); return; }
                            const rect = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
                            setMenuPos({ top: rect.bottom + 4, left: rect.right - 134 });
                            setOpenMenu(p.ticker);
                          }}
                        >···</button>
                        {menuOpen && menuPos && (
                          <div style={{ ...styles.menuDropdown, top: menuPos.top, left: menuPos.left }} onClick={(e) => e.stopPropagation()}>
                            <button style={styles.menuItem} onClick={() => {
                              setOpenMenu(null);
                              setRowAction({ ticker: p.ticker, type: 'edit', shares: String(p.sharesDisplay), entryPrice: String(p.entryPrice), stopLoss: String(p.stopLoss) });
                            }}>Edit Trade</button>
                            <button style={styles.menuItem} onClick={() => {
                              setOpenMenu(null);
                              setRowAction({ ticker: p.ticker, type: 'sell', price: p.currentPrice ? String(p.currentPrice.toFixed(2)) : '', date: todayISO(), notes: '' });
                            }}>Sell</button>
                            <div style={styles.menuDivider} />
                            <button style={{ ...styles.menuItem, ...styles.menuItemDanger }} onClick={() => { setOpenMenu(null); handleDelete(p.ticker); }}>Delete</button>
                          </div>
                        )}
                      </td>
                    </tr>

                    {/* ── expanded form row ── */}
                    {(isEditing || isSelling) && (
                      <tr key={`${p.ticker}-form`} style={{ background: '#13132a' }}>
                        <td colSpan={COL_COUNT} style={{ padding: 0, borderBottom: '2px solid #3b3b5c' }}>
                          {isEditing && rowAction?.type === 'edit' && (
                            <div style={styles.expandForm}>
                              <Field label="Shares">
                                <input
                                  className="no-spinner"
                                  style={styles.expandInput}
                                  type="number"
                                  value={rowAction.shares}
                                  onChange={(e) => setRowAction({ ...rowAction, shares: e.target.value })}
                                />
                              </Field>
                              <Field label="Cost / Share">
                                <input
                                  className="no-spinner"
                                  style={styles.expandInput}
                                  type="number"
                                  value={rowAction.entryPrice}
                                  onChange={(e) => setRowAction({ ...rowAction, entryPrice: e.target.value })}
                                />
                              </Field>
                              <Field label="Stop Loss">
                                <input
                                  className="no-spinner"
                                  style={styles.expandInput}
                                  type="number"
                                  value={rowAction.stopLoss}
                                  onChange={(e) => setRowAction({ ...rowAction, stopLoss: e.target.value })}
                                  autoFocus
                                />
                              </Field>
                              <div style={styles.expandBtns}>
                                <button
                                  style={{ ...styles.saveBtnLg, opacity: isPending ? 0.5 : 1 }}
                                  disabled={isPending}
                                  onClick={handleSaveEdit}
                                >Save</button>
                                <button style={styles.cancelBtnLg} onClick={() => setRowAction(null)}>Cancel</button>
                              </div>
                            </div>
                          )}
                          {isSelling && rowAction?.type === 'sell' && (
                            <div style={styles.expandForm}>
                              <Field label="Sell Price">
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                  <input
                                    className="no-spinner"
                                    style={styles.expandInput}
                                    type="number"
                                    value={rowAction.price}
                                    onChange={(e) => setRowAction({ ...rowAction, price: e.target.value })}
                                    autoFocus
                                  />
                                  {p.currentPrice && (
                                    <button
                                      style={styles.todayPriceBtn}
                                      onClick={() => setRowAction({ ...rowAction, price: String(p.currentPrice!.toFixed(2)) })}
                                    >Today's price</button>
                                  )}
                                </div>
                              </Field>
                              <Field label="Date">
                                <input
                                  style={styles.expandInput}
                                  type="date"
                                  value={rowAction.date}
                                  onChange={(e) => setRowAction({ ...rowAction, date: e.target.value })}
                                />
                              </Field>
<div style={styles.expandBtns}>
                                <button
                                  style={{ ...styles.saveBtnLg, opacity: isPending ? 0.5 : 1 }}
                                  disabled={isPending}
                                  onClick={handleConfirmSell}
                                >Save</button>
                                <button style={styles.cancelBtnLg} onClick={() => setRowAction(null)}>Cancel</button>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </>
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
                <td style={{ ...styles.summaryCell, textAlign: 'right', fontWeight: 700, color: totalGainAll >= 0 ? '#86efac' : '#f87171' }}>
                  {totalGainAll >= 0 ? '+' : ''}${fmtMoney(totalGainAll)}
                </td>
                <td style={{ ...styles.summaryCell, textAlign: 'right', fontWeight: 700, color: totalGainPctAll >= 0 ? '#86efac' : '#f87171' }}>
                  {totalGainPctAll >= 0 ? '+' : ''}{fmt(totalGainPctAll)}%
                </td>
                <td colSpan={5} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Trade History */}
      <div style={styles.historySection}>
        <div style={styles.historyHeader}>
          <span style={styles.historyTitle}>Trade History</span>
          {trades.length > 0 && (
            <span style={{ fontSize: 12, color: histPnlDollar >= 0 ? '#86efac' : '#f87171', fontWeight: 600 }}>
              {histPnlPct >= 0 ? '+' : ''}{fmt(histPnlPct)}% · {histPnlDollar >= 0 ? '+' : ''}${fmtMoney(histPnlDollar)}
            </span>
          )}
        </div>
        {trades.length === 0 ? (
          <div style={{ color: '#444', fontSize: 12, padding: '12px 0' }}>
            No closed trades yet. Use <strong style={{ color: '#666' }}>Sell</strong> (via ···) to record a trade.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
          <table style={{ ...styles.table, marginTop: 0 }}>
            <thead>
              <tr style={styles.headerRow}>
                <th style={styles.th}>Ticker</th>
                <th style={styles.th}>Entry Date</th>
                <th style={styles.th}>Exit Date</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Shares</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Entry</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Exit</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Gain %</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Gain $</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => {
                const c = t.pnlDollar >= 0 ? '#86efac' : '#f87171';
                return (
                  <tr key={t.id} style={styles.row}>
                    <td style={{ ...styles.td, fontWeight: 700, color: '#e2e8f0' }}>{t.ticker}</td>
                    <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{fmtDate(t.entryDate)}</td>
                    <td style={{ ...styles.td, color: '#888', fontSize: 12 }}>{fmtDate(t.exitDate)}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>{t.shares}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>${fmt(t.entryPrice)}</td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>${fmt(t.exitPrice)}</td>
                    <td style={{ ...styles.td, textAlign: 'right', color: c, fontWeight: 600 }}>
                      {t.pnlPct >= 0 ? '+' : ''}{fmt(t.pnlPct)}%
                    </td>
                    <td style={{ ...styles.td, textAlign: 'right', color: c, fontWeight: 600 }}>
                      {t.pnlDollar >= 0 ? '+' : ''}${fmtMoney(t.pnlDollar)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={styles.summaryRow}>
                <td colSpan={6} style={styles.summaryLabel}>{trades.length} trade{trades.length !== 1 ? 's' : ''} closed</td>
                <td style={{ ...styles.summaryCell, textAlign: 'right', fontWeight: 700, color: histPnlPct >= 0 ? '#86efac' : '#f87171' }}>
                  {histPnlPct >= 0 ? '+' : ''}{fmt(histPnlPct)}%
                </td>
                <td style={{ ...styles.summaryCell, textAlign: 'right', fontWeight: 700, color: histPnlDollar >= 0 ? '#86efac' : '#f87171' }}>
                  {histPnlDollar >= 0 ? '+' : ''}${fmtMoney(histPnlDollar)}
                </td>
              </tr>
            </tfoot>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</span>
      <span style={{ fontSize: 16, fontWeight: 700, color: color ?? '#e2e8f0' }}>{value}</span>
      {sub && <span style={{ fontSize: 11, color: '#666' }}>{sub}</span>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</label>
      {children}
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
  portfolio:  { display: 'flex', gap: 28, flexWrap: 'wrap', background: '#161626', border: '1px solid #2d2d3d', borderRadius: 8, padding: '12px 16px', marginBottom: 16 },
  autoBadge:  { marginLeft: 6, padding: '1px 5px', borderRadius: 3, fontSize: 9, fontWeight: 700, background: '#1e3a5f', color: '#93c5fd', verticalAlign: 'middle' },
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
  empty:      { padding: 40, color: '#555', textAlign: 'center' as const, fontSize: 14 },
  originalStop: { fontSize: 10, color: '#555', marginTop: 2 },
  raiseBtn:   { marginTop: 4, padding: '2px 7px', fontSize: 11, fontWeight: 700, background: '#1a2e1a', border: '1px solid #16a34a', color: '#86efac', borderRadius: 3, cursor: 'pointer', display: 'block' },
  // Expanded form row
  expandForm: {
    display: 'flex',
    gap: 20,
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '14px 20px',
    flexWrap: 'wrap',
  } as React.CSSProperties,
  expandInput: {
    background: '#0f0f1a',
    border: '1px solid #3b3b5c',
    color: '#e2e8f0',
    borderRadius: 4,
    padding: '6px 10px',
    fontSize: 13,
    width: 120,
    outline: 'none',
  } as React.CSSProperties,
  expandTextarea: {
    background: '#0f0f1a',
    border: '1px solid #3b3b5c',
    color: '#e2e8f0',
    borderRadius: 4,
    padding: '6px 10px',
    fontSize: 13,
    width: 200,
    resize: 'vertical' as const,
    outline: 'none',
    fontFamily: 'inherit',
  } as React.CSSProperties,
  todayPriceBtn: {
    padding: '6px 12px',
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: 'nowrap',
  } as React.CSSProperties,
  expandBtns: { display: 'flex', gap: 8, alignItems: 'flex-end', paddingBottom: 1 },
  saveBtnLg:  { padding: '6px 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 13, fontWeight: 600 },
  sellBtnLg:  { padding: '6px 20px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 13, fontWeight: 600 },
  cancelBtnLg: { padding: '6px 16px', background: 'transparent', border: '1px solid #3b3b5c', color: '#94a3b8', borderRadius: 4, cursor: 'pointer', fontSize: 13 },
  // ··· context menu
  menuBtn: {
    background: '#2d2d4a',
    border: '1px solid #3b3b5c',
    color: '#94a3b8',
    borderRadius: 4,
    cursor: 'pointer',
    padding: '2px 8px',
    fontSize: 15,
    lineHeight: 1,
    letterSpacing: 2,
    fontWeight: 700,
  } as React.CSSProperties,
  menuDropdown: {
    position: 'fixed',
    zIndex: 1000,
    background: '#1e1e2e',
    border: '1px solid #2d2d4a',
    borderRadius: 6,
    boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
    minWidth: 134,
    padding: '4px 0',
  } as React.CSSProperties,
  menuItem: {
    display: 'block',
    width: '100%',
    padding: '7px 14px',
    background: 'transparent',
    border: 'none',
    color: '#cbd5e1',
    fontSize: 13,
    textAlign: 'left',
    cursor: 'pointer',
  } as React.CSSProperties,
  menuItemDanger: { color: '#f87171' } as React.CSSProperties,
  menuDivider: { height: 1, background: '#2d2d3d', margin: '3px 0' } as React.CSSProperties,
  // Trade history
  historySection: { marginTop: 28, borderTop: '1px solid #2d2d3d', paddingTop: 20 },
  historyHeader:  { display: 'flex', alignItems: 'center', gap: 14, marginBottom: 10 },
  historyTitle:   { fontSize: 13, color: '#888', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 },
};
