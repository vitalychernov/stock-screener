import axios from 'axios';
import { Signal } from '../types';
import { PositionWithStatus, OpenPosition, ClosedTrade, ExitReason } from '../types/positions';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHAT_ID   = process.env.TELEGRAM_CHAT_ID   || '';

function isConfigured(): boolean {
  return BOT_TOKEN.length > 0 && CHAT_ID.length > 0;
}

// Network errors (ECONNRESET, timeouts) are retried; an error answer from Telegram (bad request, wrong token) is not
async function sendMessage(text: string): Promise<void> {
  if (!isConfigured()) return;
  for (const wait of [0, 5_000, 30_000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      await axios.post(
        `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
        { chat_id: CHAT_ID, text, parse_mode: 'HTML' },
        { timeout: 10_000 },
      );
      return;
    } catch (err: any) {
      console.warn('[telegram] Send failed:', err.message);
      if (err.response) return;
    }
  }
}

export async function notifyExitAlerts(ticker: string, reason: string, pnlPct: number): Promise<void> {
  if (!isConfigured()) return;
  const emoji = pnlPct >= 0 ? '✅' : '🛑';
  const text  = `${emoji} <b>${ticker}</b> Exit: ${reason} · P&L ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`;
  await sendMessage(text);
}

const ENTRY_NAME = { PULLBACK: 'Откат', BREAKOUT: 'Пробой', RECOVERY: 'Отскок' } as const;

// Shadow positions live outside the account: same messages, marked so they are not placed at the broker
const shadowMark = (shadow?: boolean) => (shadow ? '👻 ' : '');

export async function notifyAutoBuy(pos: OpenPosition, score: number, signalPrice?: number): Promise<void> {
  const text = [
    shadowMark(pos.source === 'shadow') + `🟢 <b>BUY ${pos.ticker}</b>` + (pos.entryType ? ` · ${ENTRY_NAME[pos.entryType]}` : ''),
    `${pos.shares} шт. × $${pos.entryPrice.toFixed(2)} = $${(pos.shares * pos.entryPrice).toFixed(0)} · Score ${score}`,
    `Stop $${pos.stopLoss.toFixed(2)} · TP $${pos.takeProfit.toFixed(2)}` + (signalPrice ? ` · сигнал $${signalPrice.toFixed(2)}` : ''),
  ].join('\n');
  await sendMessage(text);
}

// Evening: the day limit orders queued for the next session, so they can be placed at a broker by hand.
// Shares are sized on the current account (paper for now), each order on its own.
export async function notifyBuyOrders(orders: { signal: Signal; limit: number; shares: number; shadow?: boolean }[]): Promise<void> {
  if (orders.length === 0) return;
  const lines = orders.map(({ signal: s, limit, shares, shadow }) => [
    shadowMark(shadow) + `<b>${s.ticker}</b> лимит $${limit.toFixed(2)} · ${shares} шт. = $${(shares * limit).toFixed(0)}`,
    `Stop $${s.stopLoss.toFixed(2)} · TP $${s.takeProfit.toFixed(2)} · риск $${(shares * (limit - s.stopLoss)).toFixed(0)}`,
    (s.entryType ? `${ENTRY_NAME[s.entryType]} · ` : '') + `Score ${s.score.total}`,
  ].join('\n'));
  await sendMessage([`🕐 <b>Заявки на завтра</b> · Limit`, ...lines].join('\n\n'));
}

// 9:15 ET: what to place (or cancel) before the open, judged by the last pre-market trade against the stop
export async function notifyPremarket(checks: { signal: Signal; limit: number; shares: number; shadow?: boolean; premarket: number | null }[]): Promise<void> {
  if (checks.length === 0) return;
  const lines = checks.map(({ signal: s, limit, shares, shadow, premarket }) => {
    const mark = shadowMark(shadow);
    const order = [
      `лимит $${limit.toFixed(2)} · ${shares} шт. = $${(shares * limit).toFixed(0)}`,
      `Stop $${s.stopLoss.toFixed(2)} · TP $${s.takeProfit.toFixed(2)} · риск $${(shares * (limit - s.stopLoss)).toFixed(0)}`,
    ].join('\n');
    if (premarket == null) return mark + `❔ <b>${s.ticker}</b> ${order}\nсделок в предмаркете нет — проверь цену сам перед 9:30`;
    if (premarket <= s.stopLoss) return mark + `⛔ <b>${s.ticker}</b> не выставлять / отменить\nпремаркет $${premarket.toFixed(2)} ниже стопа $${s.stopLoss.toFixed(2)}`;
    return mark + `✅ <b>${s.ticker}</b> ${order}\nпремаркет $${premarket.toFixed(2)}`;
  });
  await sendMessage([`🌅 <b>Заявки на сегодня</b>`, ...lines].join('\n\n'));
}

const EXIT_NAME: Record<ExitReason, string> = {
  TAKE_PROFIT:          'тейк-профит',
  STOP_LOSS:            'стоп-лосс',
  STRUCTURAL_BREAKDOWN: 'слом тренда',
  TIME_EXIT:            'выход по времени',
  EARNINGS:             'перед отчётом',
};

export async function notifyAutoSell(trade: ClosedTrade, reason: ExitReason): Promise<void> {
  const emoji = trade.pnlDollar >= 0 ? '✅' : '🛑';
  const sign  = trade.pnlDollar >= 0 ? '+' : '-';
  const text  = [
    shadowMark(trade.source === 'shadow') + `${emoji} <b>SELL ${trade.ticker}</b> · ${EXIT_NAME[reason]}`,
    `${trade.shares} шт. · $${trade.entryPrice.toFixed(2)} → $${trade.exitPrice.toFixed(2)}`,
    `P&L ${sign}$${Math.abs(trade.pnlDollar).toFixed(2)} (${sign}${Math.abs(trade.pnlPct).toFixed(1)}%)`,
  ].join('\n');
  await sendMessage(text);
}

export async function notifyTrailUpdate(ticker: string, oldStop: number, newStop: number, reason: string, shadow = false): Promise<void> {
  await sendMessage(shadowMark(shadow) + `📈 <b>${ticker}</b> trailing stop $${oldStop.toFixed(2)} → $${newStop.toFixed(2)}` + (reason ? ` · ${reason}` : ''));
}

const fmtDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const fmtUsd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function notifyWeeklySummary(w: {
  from: string;
  to: string;
  buys: string[];
  open: string[];
  portfolio: { capital: number; equity: number };
}): Promise<void> {
  const ret  = ((w.portfolio.equity - w.portfolio.capital) / w.portfolio.capital) * 100;
  const sign = ret >= 0 ? '+' : '-';
  const list = (t: string[]) => (t.length ? ` (${t.join(', ')})` : '');

  const lines = [
    `📊 <b>Неделя ${fmtDay(w.from)}–${fmtDay(w.to)}</b>`,
    `BUY-сигналов: ${w.buys.length}${list(w.buys)}`,
    `Открыто позиций: ${w.open.length}${list(w.open)}`,
    `Счёт: ${fmtUsd(w.portfolio.equity)} (${sign}${Math.abs(ret).toFixed(1)}%)`,
  ];
  await sendMessage(lines.join('\n'));
}

export async function notifyDailySummary(
  watchlistSignals: Signal[],
  screenerSignals: Signal[],
  positions: PositionWithStatus[],
  _riskOn: boolean,
  _vix: number,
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

  const parts: string[] = [
    `📊 <b>Дневной отчёт</b>`,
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
