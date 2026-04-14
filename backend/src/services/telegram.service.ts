import axios from 'axios';
import { Signal } from '../types';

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
