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

export async function notifyBuySignals(signals: Signal[]): Promise<void> {
  if (!isConfigured()) return;

  const buys = signals.filter((s) => s.signal === 'BUY');
  if (buys.length === 0) return;

  const lines = buys.map((s) => {
    const entry = s.entryType === 'BREAKOUT'  ? '🔼 Пробой'
                : s.entryType === 'RECOVERY'  ? '🔄 Отскок'
                : '🔁 Откат';
    const stop  = `$${s.stopLoss.toFixed(2)}`;
    const tp    = `$${s.takeProfit.toFixed(2)}`;
    return `<b>${s.ticker}</b> ${entry} · Score ${s.score.total} · $${s.price.toFixed(2)} · Stop ${stop} · TP ${tp}`;
  });

  const text = `📈 <b>BUY Signals (${buys.length})</b>\n\n${lines.join('\n')}`;
  await sendMessage(text);
  console.log(`[telegram] Sent ${buys.length} BUY signal(s)`);
}

export async function notifyExitAlerts(ticker: string, reason: string, pnlPct: number): Promise<void> {
  if (!isConfigured()) return;
  const emoji = pnlPct >= 0 ? '✅' : '🛑';
  const text  = `${emoji} <b>${ticker}</b> Exit: ${reason} · P&L ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`;
  await sendMessage(text);
}

export async function notifyPositionExits(positions: PositionWithStatus[]): Promise<void> {
  if (!isConfigured()) return;

  const alerts = positions.filter((p) => p.exitSignal !== null);
  if (alerts.length === 0) return;

  const lines = alerts.map((p) => {
    const sig    = p.exitSignal!;
    const emoji  = sig.pnlPct >= 0 ? '✅' : '🛑';
    const pnl    = `${sig.pnlPct >= 0 ? '+' : ''}${sig.pnlPct.toFixed(1)}%`;
    return `${emoji} <b>${p.ticker}</b> · ${sig.exitReason} · P&L ${pnl}\n  ${sig.recommendation}`;
  });

  const text = `⚠️ <b>Exit Alerts (${alerts.length})</b>\n\n${lines.join('\n\n')}`;
  await sendMessage(text);
  console.log(`[telegram] Sent ${alerts.length} exit alert(s)`);
}

export async function notifyDailySummary(
  watchlistSignals: Signal[],
  screenerSignals: Signal[],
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
    .sort((a, b) => b.score.total - a.score.total)
    .slice(0, 7);

  const macro  = riskOn ? '🟢 Risk ON' : '🔴 Risk OFF';
  const vixStr = `VIX ${vix.toFixed(1)}`;

  const topBuysLines = allBuys
    .map((s) => {
      const entry = s.entryType === 'BREAKOUT' ? '🔼' : s.entryType === 'RECOVERY' ? '🔄' : '🔁';
      return `  ${entry} <b>${s.ticker}</b> · Score ${s.score.total} · $${s.price.toFixed(2)} · Stop $${s.stopLoss.toFixed(2)}`;
    })
    .join('\n');

  const text = [
    `📊 <b>Дневной отчёт</b> · ${macro} · ${vixStr}`,
    ``,
    `📋 <b>Watchlist</b> (${wTotal}): BUY <b>${wBuys}</b> · HOLD ${wHolds} · SKIP ${wSkips}`,
    `🔍 <b>Screener</b> (${sTotal}): BUY <b>${sBuys}</b> · HOLD ${sHolds} · SKIP ${sSkips}`,
    allBuys.length > 0 ? `\n🎯 <b>Топ BUY сигналы:</b>\n${topBuysLines}` : `\n⛔️ BUY сигналов нет`,
  ].join('\n');

  await sendMessage(text);
  console.log(`[telegram] Daily summary sent (watchlist ${wTotal}, screener ${sTotal}, buys ${wBuys + sBuys})`);
}
