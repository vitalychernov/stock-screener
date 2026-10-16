import { useEffect, useRef } from 'react';
import { themeColor, useTheme } from '../theme';
import { createChart, ColorType, IChartApi, ISeriesApi, LineData } from 'lightweight-charts';

interface PricePoint {
  date: string;
  close: number;
}

interface Props {
  data: PricePoint[];
  ma20: number;
  ma50: number;
  price: number;
  stopLoss: number;
  takeProfit: number;
}

export function StockChart({ data, ma20, ma50, price, stopLoss, takeProfit }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const theme = useTheme();

  useEffect(() => {
    if (!containerRef.current || data.length === 0) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: themeColor('bg-page') },
        textColor: themeColor('text-3'),
      },
      grid: {
        vertLines: { color: themeColor('line-soft') },
        horzLines: { color: themeColor('line-soft') },
      },
      width: containerRef.current.clientWidth,
      height: 320,
      timeScale: { borderColor: themeColor('line') },
      rightPriceScale: { borderColor: themeColor('line') },
    });

    chartRef.current = chart;

    // Price line
    const lineSeries = chart.addLineSeries({
      color: '#3b82f6',
      lineWidth: 2,
    });

    const lineData: LineData[] = data.map((d) => ({
      time: d.date as any,
      value: d.close,
    }));
    lineSeries.setData(lineData);
    seriesRef.current = lineSeries;

    // MA20 line
    const ma20Series = chart.addLineSeries({
      color: '#f59e0b',
      lineWidth: 1,
      lineStyle: 2,
    });
    if (data.length > 0) {
      const lastTime = data[data.length - 1].date as any;
      const firstTime = data[0].date as any;
      ma20Series.setData([
        { time: firstTime, value: ma20 },
        { time: lastTime, value: ma20 },
      ]);
    }

    // MA50 line
    const ma50Series = chart.addLineSeries({
      color: '#8b5cf6',
      lineWidth: 1,
      lineStyle: 2,
    });
    if (data.length > 0) {
      const lastTime = data[data.length - 1].date as any;
      const firstTime = data[0].date as any;
      ma50Series.setData([
        { time: firstTime, value: ma50 },
        { time: lastTime, value: ma50 },
      ]);
    }

    // Stop loss / take profit lines via price lines
    lineSeries.createPriceLine({
      price: stopLoss,
      color: '#ef4444',
      lineWidth: 1,
      lineStyle: 3,
      axisLabelVisible: true,
      title: 'SL',
    });

    lineSeries.createPriceLine({
      price: takeProfit,
      color: '#22c55e',
      lineWidth: 1,
      lineStyle: 3,
      axisLabelVisible: true,
      title: 'TP',
    });

    lineSeries.createPriceLine({
      price,
      color: themeColor('text-3'),
      lineWidth: 1,
      lineStyle: 1,
      axisLabelVisible: true,
      title: 'Now',
    });

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [data, ma20, ma50, price, stopLoss, takeProfit, theme]);

  return (
    <div>
      <div ref={containerRef} />
      <div style={styles.legend}>
        <span style={{ color: '#3b82f6' }}>— Price</span>
        <span style={{ color: 'var(--c-amber-2)' }}>-- MA20</span>
        <span style={{ color: '#8b5cf6' }}>-- MA50</span>
        <span style={{ color: '#22c55e' }}>TP: ${takeProfit.toFixed(2)}</span>
        <span style={{ color: '#ef4444' }}>SL: ${stopLoss.toFixed(2)}</span>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  legend: {
    display: 'flex',
    gap: 16,
    padding: '8px 4px',
    fontSize: 12,
    color: 'var(--c-text-muted)',
    flexWrap: 'wrap',
  },
};
