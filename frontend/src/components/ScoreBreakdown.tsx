import { ScoreBreakdown as ScoreBreakdownType } from '../types';

interface Props {
  score: ScoreBreakdownType;
}

interface Bar {
  label: string;
  value: number;
  max: number;
  color: string;
}

export function ScoreBreakdown({ score }: Props) {
  const bars: Bar[] = [
    { label: 'Fundamentals', value: score.fundamentals, max: 40, color: '#3b82f6' },
    { label: 'Valuation', value: score.valuation, max: 30, color: '#8b5cf6' },
    { label: 'Momentum', value: score.momentum, max: 20, color: 'var(--c-amber-2)' },
    { label: 'Macro', value: score.macro, max: 10, color: '#10b981' },
  ];

  const totalColor = score.total >= 70 ? '#16a34a' : score.total >= 50 ? '#ca8a04' : '#6b7280';

  return (
    <div style={styles.container}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 16 }}>
        <span style={{ fontSize: 32, fontWeight: 800, color: totalColor }}>{score.total}</span>
        <span style={{ color: 'var(--c-text-muted)', fontSize: 14 }}>/ 100</span>
      </div>

      {bars.map((bar) => (
        <div key={bar.label} style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>{bar.label}</span>
            <span style={{ fontSize: 12, color: 'var(--c-text)', fontWeight: 600 }}>
              {bar.value} / {bar.max}
            </span>
          </div>
          <div style={{ background: 'var(--c-line)', borderRadius: 4, height: 8, overflow: 'hidden' }}>
            <div
              style={{
                width: `${(bar.value / bar.max) * 100}%`,
                height: '100%',
                background: bar.color,
                borderRadius: 4,
                transition: 'width 0.4s ease',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    background: 'var(--c-bg-card)',
    border: '1px solid var(--c-line)',
    borderRadius: 8,
    padding: 16,
  },
};
