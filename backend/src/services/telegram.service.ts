import axios from 'axios';
import { Signal } from '../types';
import { PositionWithStatus } from '../types/positions';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHAT_ID   = process.env.TELEGRAM_CHAT_ID   || '';

function isConfigured(): boolean {
  return BOT_TOKEN.length > 0 && CHAT_ID.length > 0;
}

async function sendMessage(text: string): Promise<void> {
  if (!isConfigured()) return;
  try {
    await axios.post(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
      { chat_id: CHAT_ID, text, parse_mode: 'HTML' },
      { timeout: 10_000 },
    );
  } catch (err: any) {
    console.warn('[telegram] Send failed:', err.message);
  }
}

export async function notifyExitAlerts(ticker: string, reason: string, pnlPct: number): Promise<void> {
  if (!isConfigured()) return;
  const emoji = pnlPct >= 0 ? '✅' : '🛑';
  const text  = `${emoji} <b>${ticker}</b> Exit: ${reason} · P&L ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`;
  await sendMessage(text);
}

export async function notifyDailySummary(
  watchlistSignals: Signal[],
  screenerSignals: Signal[],
  positions: PositionWithStatus[],
  riskOn: boolean,
  vix: number,
): Promise<void> {
  if (!isConfigured()) return;

  const wTotal = watchlistSignals.length;
  const wBuys  = watchlistSignals.filter((s) => s.signal === 'BUY').length;
  const wHolds = watchlistSignals.filter((s) => s.signal === 'HOLD').length;
  const wSkips = watchlistSignals.filter((s) => s.signal === 'SKIP').length;

  const sTotal = screenerSignals.length;
  const sBuys  = screenerSignals.filter((s) => s.signal === 'BUY').length;
  const sHolds = screenerSignals.filter((s) => s.signal === 'HOLD').length;
  const sSkips = screenerSignals.filter((s) => s.signal === 'SKIP').length;

  const allBuys = [...watchlistSignals, ...screenerSignals]
    .filter((s) => s.signal === 'BUY')
    .sort((a, b) => b.score.total - a.score.total);

  const exitAlerts = positions.filter((p) => p.exitSignal !== null);

  const macro  = riskOn ? '🟢 Risk ON' : '🔴 Risk OFF';
  const vixStr = `VIX ${vix.toFixed(1)}`;

  const parts: string[] = [
    `📊 <b>Дневной отчёт</b> · ${macro} · ${vixStr}`,
    ``,
    `📋 <b>Watchlist</b> (${wTotal}): BUY <b>${wBuys}</b> · HOLD ${wHolds} · SKIP ${wSkips}`,
    `🔍 <b>Screener</b> (${sTotal}): BUY <b>${sBuys}</b> · HOLD ${sHolds} · SKIP ${sSkips}`,
  ];

  if (allBuys.length > 0) {
    const buyLines = allBuys.map((s) => {
      const entry = s.entryType === 'BREAKOUT' ? '🔼' : s.entryType === 'RECOVERY' ? '🔄' : '🔁';
      return `  ${entry} <b>${s.ticker}</b> · Score ${s.score.total} · $${s.price.toFixed(2)} · Stop $${s.stopLoss.toFixed(2)} · TP $${s.takeProfit.toFixed(2)}`;
    });
    parts.push(``, `🎯 <b>BUY сигналы (${allBuys.length}):</b>`, ...buyLines);
  } else {
    parts.push(``, `⛔️ BUY сигналов нет`);
  }

  if (exitAlerts.length > 0) {
    const exitLines = exitAlerts.map((p) => {
      const sig   = p.exitSignal!;
      const emoji = sig.pnlPct >= 0 ? '✅' : '🛑';
      const pnl   = `${sig.pnlPct >= 0 ? '+' : ''}${sig.pnlPct.toFixed(1)}%`;
      return `  ${emoji} <b>${p.ticker}</b> · ${sig.exitReason} · P&L ${pnl}`;
    });
    parts.push(``, `⚠️ <b>Exit Alerts (${exitAlerts.length}):</b>`, ...exitLines);
  }

  await sendMessage(parts.join('\n'));
  console.log(`[telegram] Daily summary sent (watchlist ${wTotal}, screener ${sTotal}, buys ${allBuys.length}, exits ${exitAlerts.length})`);
}
