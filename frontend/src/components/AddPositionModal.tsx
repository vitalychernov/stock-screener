import { useState } from 'react';
import { Signal } from '../types';
import { addPosition } from '../api/client';

interface Props {
  signal: Signal;
  onClose: () => void;
  onAdded: () => void;
}

type InputMode = 'shares' | 'dollars';

export function AddPositionModal({ signal, onClose, onAdded }: Props) {
  const [mode, setMode] = useState<InputMode>('dollars');
  const [sharesInput, setSharesInput] = useState('');
  const [dollarsInput, setDollarsInput] = useState('1000');
  const [entryPrice, setEntryPrice] = useState(String(signal.price.toFixed(2)));
  const [stopLoss, setStopLoss] = useState(String(signal.stopLoss.toFixed(2)));
  const [takeProfit, setTakeProfit] = useState(String(signal.takeProfit.toFixed(2)));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const price = Number(entryPrice) || signal.price;

  const computedShares = mode === 'dollars'
    ? Math.floor(Number(dollarsInput) / price) || 0
    : Number(sharesInput) || 0;

  const computedDollars = mode === 'shares'
    ? (Number(sharesInput) * price).toFixed(0)
    : dollarsInput;

  const handleSubmit = async () => {
    setError(null);
    const shares = computedShares;
    if (!shares || shares <= 0) { setError('Enter a valid shares or dollar amount'); return; }
    setSubmitting(true);
    try {
      await addPosition({
        ticker:      signal.ticker,
        entryPrice:  Number(entryPrice),
        stopLoss:    Number(stopLoss),
        takeProfit:  Number(takeProfit),
        takeProfit2: signal.takeProfit2,
        shares,
        entryAtr:    signal.atr,
        entryType:   signal.entryType ?? signal.setup ?? undefined,
      });
      onAdded();
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={(e) => e.stopPropagation()}>
        <div style={modalHeader}>
          <div>
            <span style={tickerLabel}>{signal.ticker}</span>
            <span style={companyLabel}>{signal.companyName}</span>
          </div>
          <button style={closeBtn} onClick={onClose}>✕</button>
        </div>

        <div style={fieldRow}>
          <Field label="Entry Price" value={entryPrice} onChange={setEntryPrice} prefix="$" />
          <Field label="Stop Loss" value={stopLoss} onChange={setStopLoss} prefix="$" color="var(--c-red)" />
          <Field label="Take Profit" value={takeProfit} onChange={setTakeProfit} prefix="$" color="var(--c-green)" />
        </div>

        <div style={modeRow}>
          <span style={modeLabel}>Position size by:</span>
          <button
            style={{ ...modeBtn, ...(mode === 'shares' ? modeBtnActive : {}) }}
            onClick={() => setMode('shares')}
          >Shares</button>
          <button
            style={{ ...modeBtn, ...(mode === 'dollars' ? modeBtnActive : {}) }}
            onClick={() => setMode('dollars')}
          >$ Amount</button>
        </div>

        {mode === 'shares' ? (
          <div style={fieldRow}>
            <Field label="Shares" value={sharesInput} onChange={setSharesInput} />
            <div style={calcInfo}>≈ ${Number(computedDollars).toLocaleString()} at market</div>
          </div>
        ) : (
          <div style={fieldRow}>
            <Field label="Dollar Amount" value={dollarsInput} onChange={setDollarsInput} prefix="$" />
            <div style={calcInfo}>≈ {computedShares} shares at ${price.toFixed(2)}</div>
          </div>
        )}

        {signal.positionSize && (
          <div style={suggestion}>
            Suggested (1% risk): {signal.positionSize.shares} shares
            (${Math.round(signal.positionSize.dollarAmount).toLocaleString()})
          </div>
        )}

        {error && <div style={errorBox}>{error}</div>}

        <div style={actions}>
          <button style={cancelBtn} onClick={onClose}>Cancel</button>
          <button style={submitBtn} onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Adding...' : 'Add Position'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({
  label, value, onChange, prefix, color,
}: {
  label: string; value: string; onChange: (v: string) => void;
  prefix?: string; color?: string;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label style={fieldLabel}>{label}</label>
      <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
        {prefix && <span style={{ ...prefixStyle, color: color ?? 'var(--c-text-muted)' }}>{prefix}</span>}
        <input
          style={{ ...inputStyle, color: color ?? 'var(--c-text)', paddingLeft: prefix ? 18 : 8 }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const modal: React.CSSProperties = {
  background: 'var(--c-bg-input-alt)', border: '1px solid var(--c-line)', borderRadius: 10,
  padding: 20, width: 400, maxWidth: '95vw', display: 'flex', flexDirection: 'column', gap: 14,
};
const modalHeader: React.CSSProperties = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
};
const tickerLabel: React.CSSProperties = {
  fontWeight: 700, fontSize: 16, color: 'var(--c-text)', marginRight: 8,
};
const companyLabel: React.CSSProperties = {
  fontSize: 12, color: 'var(--c-text-dim)',
};
const closeBtn: React.CSSProperties = {
  background: 'transparent', border: 'none', color: 'var(--c-text-dim)', cursor: 'pointer',
  fontSize: 14, padding: '0 4px',
};
const fieldRow: React.CSSProperties = {
  display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end',
};
const fieldLabel: React.CSSProperties = {
  fontSize: 10, color: 'var(--c-text-dim)', textTransform: 'uppercase', letterSpacing: 0.5,
};
const inputStyle: React.CSSProperties = {
  background: 'var(--c-bg-page)', border: '1px solid var(--c-line)', borderRadius: 4,
  padding: '5px 8px', fontSize: 13, width: 90,
};
const prefixStyle: React.CSSProperties = {
  position: 'absolute', left: 6, fontSize: 12, pointerEvents: 'none',
};
const modeRow: React.CSSProperties = {
  display: 'flex', gap: 6, alignItems: 'center',
};
const modeLabel: React.CSSProperties = {
  fontSize: 11, color: 'var(--c-text-muted)', marginRight: 4,
};
const modeBtn: React.CSSProperties = {
  padding: '3px 10px', background: 'var(--c-bg-card)', border: '1px solid var(--c-line)',
  borderRadius: 4, color: 'var(--c-text-muted)', cursor: 'pointer', fontSize: 12,
};
const modeBtnActive: React.CSSProperties = {
  background: 'var(--c-blue-bg)', border: '1px solid #2563eb', color: 'var(--c-blue)',
};
const calcInfo: React.CSSProperties = {
  fontSize: 12, color: 'var(--c-blue)', alignSelf: 'flex-end', paddingBottom: 6,
};
const suggestion: React.CSSProperties = {
  fontSize: 11, color: 'var(--c-text-muted)', background: 'var(--c-bg-row-alt)', borderRadius: 4,
  padding: '6px 10px', borderLeft: '2px solid var(--c-line)',
};
const errorBox: React.CSSProperties = {
  background: 'var(--c-red-bg)', border: '1px solid var(--c-red-line)', color: 'var(--c-red-2)',
  padding: '8px 12px', borderRadius: 4, fontSize: 12,
};
const actions: React.CSSProperties = {
  display: 'flex', gap: 8, justifyContent: 'flex-end',
};
const cancelBtn: React.CSSProperties = {
  padding: '6px 14px', background: 'transparent', border: '1px solid var(--c-line)',
  borderRadius: 4, color: 'var(--c-text-muted)', cursor: 'pointer', fontSize: 13,
};
const submitBtn: React.CSSProperties = {
  padding: '6px 16px', background: '#16a34a', color: '#fff', border: 'none',
  borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13,
};
