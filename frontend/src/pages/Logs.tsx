import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLogs, LogLine } from '../api/client';

const LEVEL_COLOR: Record<LogLine['level'], string> = {
  info:  '#94a3b8',
  warn:  '#fbbf24',
  error: '#f87171',
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

export function Logs() {
  const [lines, setLines]   = useState<LogLine[]>([]);
  const [filter, setFilter] = useState('');
  const [auto, setAuto]     = useState(true);
  const [error, setError]   = useState<string | null>(null);

  const load = () => {
    fetchLogs()
      .then((d) => { setLines(d.lines); setError(null); })
      .catch((e) => setError(e.message));
  };

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!auto) return;
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [auto]);

  const q = filter.trim().toLowerCase();
  const visible = lines.filter((l) => !q || l.msg.toLowerCase().includes(q)).reverse();

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <Link to="/" style={styles.back}>← Dashboard</Link>
        <h2 style={styles.title}>Server logs</h2>
        <input
          style={styles.input}
          placeholder="Filter, e.g. autotrade, SKIP, telegram, error"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <label style={styles.auto}>
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> auto-refresh 10s
        </label>
        <button style={styles.button} onClick={load}>Refresh</button>
      </div>
      <div style={styles.meta}>
        Newest first · {visible.length} of {lines.length} lines · since the last server restart
      </div>
      {error && <div style={styles.error}>{error}</div>}
      <div style={styles.log}>
        {visible.map((l, i) => (
          <div key={i} style={styles.line}>
            <span style={styles.time}>{fmtTime(l.time)}</span>
            <span style={{ ...styles.msg, color: LEVEL_COLOR[l.level] }}>{l.msg}</span>
          </div>
        ))}
        {visible.length === 0 && !error && <div style={styles.empty}>No log lines.</div>}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { minHeight: '100vh', background: '#0f0f1a', color: '#e2e8f0', padding: '16px 20px', fontFamily: 'Inter, system-ui, sans-serif' },
  header: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 },
  back:   { color: '#60a5fa', textDecoration: 'none', fontSize: 13 },
  title:  { margin: 0, fontSize: 18, fontWeight: 700 },
  input:  { flex: '1 1 260px', background: '#13131f', border: '1px solid #2d2d3d', color: '#e2e8f0', borderRadius: 6, padding: '6px 10px', fontSize: 13 },
  auto:   { fontSize: 12, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 4 },
  button: { padding: '5px 14px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 },
  meta:   { fontSize: 11, color: '#666', marginBottom: 8 },
  error:  { background: '#3b0a0a', border: '1px solid #7f1d1d', color: '#fca5a5', padding: '8px 12px', borderRadius: 6, marginBottom: 8, fontSize: 13 },
  log:    { background: '#0b0b14', border: '1px solid #1e1e2e', borderRadius: 8, padding: 10, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12 },
  line:   { display: 'flex', gap: 12, padding: '2px 0', borderBottom: '1px solid #13131f' },
  time:   { color: '#555', whiteSpace: 'nowrap', flexShrink: 0 },
  msg:    { whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
  empty:  { color: '#555', padding: 20, textAlign: 'center' },
};
