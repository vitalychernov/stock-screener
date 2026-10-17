import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchFunnel, fetchPositions, fetchTradeHistory } from '../api/client';
import { FunnelEntry, OrderRecord, SetupName, SetupStats } from '../types';

const SETUPS: { key: SetupName; label: string }[] = [
  { key: 'BREAKOUT', label: 'Пробой' },
  { key: 'PULLBACK', label: 'Откат' },
  { key: 'RECOVERY', label: 'Отскок' },
];

const emptyStats = (): SetupStats => ({ matched: 0, buy: 0, rr: 0, score: 0, earnings: 0, screen: 0 });

function totals(entries: FunnelEntry[]): Record<SetupName, SetupStats> {
  const out = { BREAKOUT: emptyStats(), PULLBACK: emptyStats(), RECOVERY: emptyStats() };
  for (const e of entries) {
    if (!e.setups) continue;
    for (const { key } of SETUPS) {
      for (const f of Object.keys(out[key]) as (keyof SetupStats)[]) out[key][f] += e.setups[key][f];
    }
  }
  return out;
}

const DAY_COLS: { w: number; hide?: boolean }[] = [
  { w: 115 }, { w: 105, hide: true }, { w: 115 }, { w: 90, hide: true }, { w: 105 }, { w: 120, hide: true }, { w: 140 },
];

const DAYS_WIDTH = DAY_COLS.reduce((sum, c) => sum + c.w, 0);

function SetupTable({ data }: { data: Record<SetupName, SetupStats> }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={styles.table} className="history-table">
        <thead>
          <tr style={styles.headerRow}>
            <th style={styles.th} className="sticky-col">Паттерн</th>
            <th style={styles.th}>Подошло</th>
            <th style={styles.th}>К покупке</th>
            <th style={styles.th}>R:R &lt; 2</th>
            <th style={styles.th}>Score</th>
            <th style={styles.th}>Отчёт</th>
            <th style={styles.th}>Фундамент</th>
          </tr>
        </thead>
        <tbody>
          {SETUPS.map(({ key, label }, i) => (
            <tr key={key} style={{ background: i % 2 === 1 ? 'var(--c-bg-zebra)' : undefined, ['--row-bg' as string]: i % 2 === 1 ? 'var(--c-bg-zebra)' : undefined }}>
              <td className="sticky-col" style={{ ...styles.td, fontWeight: 600 }}>{label}</td>
              <td style={styles.td}>{data[key].matched}</td>
              <td style={{ ...styles.td, color: 'var(--c-green)', fontWeight: 600 }}>{data[key].buy}</td>
              <td style={styles.td}>{data[key].rr}</td>
              <td style={styles.td}>{data[key].score}</td>
              <td style={styles.td}>{data[key].earnings}</td>
              <td style={styles.td}>{data[key].screen}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const nyDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

const STATUS: Record<OrderRecord['status'], string> = { PENDING: 'ждёт', FILLED: 'исполнена', SKIPPED: 'пропущена', EXPIRED: 'истекла' };

function reasonRu(r: string): string {
  return r
    .replace(/^opened \$(\S+) below stop \$(\S+)$/, 'открытие $$$1 ниже стопа $$$2')
    .replace('limit not reached', 'лимит не достигнут')
    .replace('already in positions', 'уже в позициях')
    .replace(/^closed less than (\d+) days ago$/, 'закрыта менее $1 дн. назад')
    .replace(/^max (\d+) positions$/, 'максимум $1 позиций')
    .replace(/^already (\d+) positions in (.+)$/, 'уже $1 поз. в секторе $2')
    .replace(/^not enough cash.*$/, 'не хватает денег на одну акцию')
    .replace(/^open risk would exceed (.+)$/, 'суммарный риск выше $1');
}

// Entries with order records use the real outcome; older ones count a BUY as bought if a position was opened for it within 4 days
function boughtTickers(e: FunnelEntry, fills: { ticker: string; day: string }[]): string[] {
  if (e.orders) return e.orders.filter((o) => o.status === 'FILLED').map((o) => o.ticker);
  return e.buys.filter((t) => fills.some((f) => f.ticker === t && daysBetween(e.date, f.day) >= 1 && daysBetween(e.date, f.day) <= 4));
}

function useIsPhone() {
  const q = '(max-width: 520px)';
  const [phone, setPhone] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setPhone(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

export function Funnel() {
  const phone = useIsPhone();
  const [entries, setEntries] = useState<FunnelEntry[]>([]);
  const [open, setOpen]       = useState<string | null>(null);
  const [error, setError]     = useState<string | null>(null);

  const [fills, setFills]   = useState<{ ticker: string; day: string }[]>([]);
  const [book, setBook]     = useState<{ positions: unknown[]; trades: unknown[] }>({ positions: [], trades: [] });
  const [copied, setCopied]   = useState<string | null>(null);

  useEffect(() => {
    fetchFunnel()
      .then((d) => setEntries([...d].reverse()))
      .catch((e) => setError(e.message));
    Promise.all([fetchPositions(), fetchTradeHistory()])
      .then(([p, h]) => { setBook({ positions: p.positions, trades: h.trades }); setFills([...p.positions, ...h.trades].map((x) => ({ ticker: x.ticker, day: nyDay(x.entryDate) }))); })
      .catch(() => {});
  }, []);

  const copyAll = async () => {
    const json = JSON.stringify({ funnel: [...entries].reverse(), trades: book.trades, positions: book.positions });
    try {
      await navigator.clipboard.writeText(json);
      setCopied(`Скопировано · ${Math.round(json.length / 1024)} КБ`);
    } catch {
      setCopied('Не удалось скопировать');
    }
    setTimeout(() => setCopied(null), 4000);
  };

  return (
    <div style={styles.page}>
      <div style={{ ...styles.header, maxWidth: DAYS_WIDTH }}>
        <Link to="/" style={styles.back}>← Dashboard</Link>
        <h2 style={styles.title}>Statistics</h2>
        <div style={styles.actions}>
          {copied && <span style={styles.copied}>{copied}</span>}
          <button style={styles.button} onClick={copyAll} disabled={entries.length === 0}>Export</button>
        </div>
      </div>
      {error && <div style={styles.error}>{error}</div>}
      {entries.length === 0 && !error && <div style={styles.empty}>Пока нет записей.</div>}

      {entries.length > 0 && (
        <>
          <div style={styles.section}>Итого по паттернам · {entries.length} дн.</div>
          <SetupTable data={totals(entries)} />

          <div style={styles.section}>По дням</div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ ...styles.table, tableLayout: 'fixed', width: DAYS_WIDTH }} className="history-table stat-days">
              <colgroup>
                {DAY_COLS.map((c, i) => <col key={i} style={{ width: c.w }} className={c.hide ? 'col-hide' : undefined} />)}
              </colgroup>
              <thead>
                <tr style={styles.headerRow}>
                  <th style={styles.th}>Дата</th>
                  <th style={styles.th} className="col-hide">Проверено</th>
                  <th style={styles.th}>Кандидатов</th>
                  <th style={styles.th} className="col-hide">R:R &lt; 2</th>
                  <th style={styles.th}>К покупке</th>
                  <th style={styles.th} className="col-hide">Тикеры</th>
                  <th style={styles.th}>Исполнено</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <Fragment key={e.date}>
                    <tr
                      style={{ background: i % 2 === 1 ? 'var(--c-bg-zebra)' : undefined, cursor: 'pointer' }}
                      onClick={() => setOpen(open === e.date ? null : e.date)}
                    >
                      <td style={{ ...styles.td, color: 'var(--c-blue)', fontWeight: 600 }}>{e.date}</td>
                      <td className="col-hide" style={styles.td}>{e.analyzed}</td>
                      <td style={styles.td}>{e.strong}</td>
                      <td className="col-hide" style={styles.td}>{e.strongRrBelow2}</td>
                      <td style={{ ...styles.td, color: e.buy ? 'var(--c-green)' : undefined, fontWeight: 600 }}>{e.buy}<div className="m-company">{e.buys.join(', ')}</div></td>
                      <td className="col-hide" style={styles.td}>{e.buys.join(', ') || '—'}</td>
                      <td style={{ ...styles.td, fontWeight: 600 }}>
                        {boughtTickers(e, fills).length}
                        <div className="m-company">{boughtTickers(e, fills).join(', ')}</div>
                        <span className="desktop-only" style={{ fontWeight: 400, color: 'var(--c-text-2)' }}>{boughtTickers(e, fills).length ? ` ${boughtTickers(e, fills).join(', ')}` : ''}</span>
                      </td>
                    </tr>
                    {open === e.date && (
                      <tr>
                        <td colSpan={phone ? 4 : 7} style={styles.detail}>
                          {e.setups && <SetupTable data={e.setups} />}
                          {e.orders && e.orders.length > 0 && (
                            <>
                              <div style={styles.section}>Заявки</div>
                              {e.orders.map((o) => (
                                <div key={o.ticker} style={styles.order}>
                                  <b>{o.ticker}</b> · {STATUS[o.status]} · лимит ${o.limit.toFixed(2)}
                                  {o.open != null && ` · открытие $${o.open.toFixed(2)}`}
                                  {o.fill != null && ` · вход $${o.fill.toFixed(2)}`}
                                  {o.reason && ` · ${reasonRu(o.reason)}`}
                                </div>
                              ))}
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:      { minHeight: '100vh', background: 'var(--c-bg-page)', color: 'var(--c-text)', padding: '16px 20px', fontFamily: 'Inter, system-ui, sans-serif' },
  header:    { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 },
  button:    { padding: '5px 14px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 },
  actions:   { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 },
  copied:    { fontSize: 12, color: 'var(--c-text-3)' },
  back:      { color: 'var(--c-blue)', textDecoration: 'none', fontSize: 13 },
  title:     { margin: 0, fontSize: 18, fontWeight: 700 },
  section:   { fontSize: 13, fontWeight: 600, color: 'var(--c-text-3)', margin: '16px 0 6px' },
  table:     { width: 'auto', maxWidth: '100%', borderCollapse: 'collapse', fontSize: 13 },
  headerRow: { background: 'var(--c-bg-head)' },
  th:        { padding: '6px 10px', textAlign: 'left', fontWeight: 600, fontSize: 12, color: 'var(--c-text-3)', whiteSpace: 'nowrap' },
  td:        { padding: '6px 10px', whiteSpace: 'nowrap' },
  detail:    { padding: '4px 10px 12px', background: 'var(--c-bg-panel)' },
  order:     { fontSize: 12, padding: '2px 0', color: 'var(--c-text-2)' },
  error:     { background: 'var(--c-red-bg)', border: '1px solid var(--c-red-line)', color: 'var(--c-red-2)', padding: '8px 12px', borderRadius: 6, marginBottom: 8, fontSize: 13 },
  empty:     { color: 'var(--c-text-faint)', padding: 12, fontSize: 13 },
};
