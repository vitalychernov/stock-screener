import axios from 'axios';
import { Signal, FunnelEntry, SetupStats } from '../types';
import { PositionWithStatus, OpenPosition, ClosedTrade, ExitReason } from '../types/positions';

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

const ENTRY_NAME = { PULLBACK: 'Откат', BREAKOUT: 'Пробой', RECOVERY: 'Отскок' } as const;

export async function notifyAutoBuy(pos: OpenPosition, score: number, signalPrice?: number): Promise<void> {
  const text = [
    `🟢 <b>BUY ${pos.ticker}</b> (paper)` + (pos.entryType ? ` · ${ENTRY_NAME[pos.entryType]}` : ''),
    `${pos.shares} шт. × $${pos.entryPrice.toFixed(2)} = $${(pos.shares * pos.entryPrice).toFixed(0)} · Score ${score}`,
    `Stop $${pos.stopLoss.toFixed(2)} · TP $${pos.takeProfit.toFixed(2)}` + (signalPrice ? ` · сигнал $${signalPrice.toFixed(2)}` : ''),
  ].join('\n');
  await sendMessage(text);
}

export async function notifyAutoSell(trade: ClosedTrade, reason: ExitReason): Promise<void> {
  const emoji = trade.pnlDollar >= 0 ? '✅' : '🛑';
  const sign  = trade.pnlDollar >= 0 ? '+' : '-';
  const text  = [
    `${emoji} <b>SELL ${trade.ticker}</b> (paper) · ${reason}`,
    `${trade.shares} шт. · $${trade.entryPrice.toFixed(2)} → $${trade.exitPrice.toFixed(2)}`,
    `P&L ${sign}$${Math.abs(trade.pnlDollar).toFixed(2)} (${sign}${Math.abs(trade.pnlPct).toFixed(1)}%)`,
  ].join('\n');
  await sendMessage(text);
}

export async function notifyTrailUpdate(ticker: string, oldStop: number, newStop: number, reason: string): Promise<void> {
  await sendMessage(`📈 <b>${ticker}</b> trailing stop $${oldStop.toFixed(2)} → $${newStop.toFixed(2)} · ${reason}`);
}

const SETUP_NAMES: [keyof NonNullable<FunnelEntry['setups']>, string][] = [
  ['PULLBACK', 'Откат'], ['BREAKOUT', 'Пробой'], ['RECOVERY', 'Отскок'],
];

const fmtDay = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const fmtUsd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function setupLines(setups: NonNullable<FunnelEntry['setups']>): string[] {
  return SETUP_NAMES.map(([key, name]) => {
    const s: SetupStats = setups[key];
    const parts = [
      s.buy      ? `BUY ${s.buy}`           : '',
      s.rr       ? `R:R ${s.rr}`            : '',
      s.score    ? `score ${s.score}`       : '',
      s.earnings ? `отчёт ${s.earnings}`    : '',
      s.screen   ? `фундамент ${s.screen}`  : '',
    ].filter(Boolean);
    return `${name} ${s.matched}` + (parts.length ? `: ${parts.join(' · ')}` : '');
  });
}

// Evening heartbeat: the run happened, and what each entry pattern found
export async function notifyRunSummary(e: FunnelEntry): Promise<void> {
  const buys = e.buy > 0 ? `BUY ${e.buy} (${e.buys.join(', ')})` : 'BUY 0';
  const lines = [
    `📋 <b>Прогон ${fmtDay(e.date)}</b>: ${e.candidates} кандидатов из ${e.universe ?? '—'} · ${buys}`,
    ...(e.setups ? setupLines(e.setups) : []),
  ];
  await sendMessage(lines.join('\n'));
}

export async function notifyWeeklySummary(w: {
  from: string;
  to: string;
  runs: number;
  daysWithBuy: number;
  buyTickers: string[];
  setups: NonNullable<FunnelEntry['setups']>;
  closed: ClosedTrade[];
  opened: number;
  portfolio: { capital: number; equity: number; cash: number; positions: number; openRiskPct: number; maxOpenRiskPct: number };
}): Promise<void> {
  const pnl  = w.closed.reduce((sum, t) => sum + t.pnlDollar, 0);
  const wins = w.closed.filter((t) => t.pnlDollar > 0).length;
  const ret  = ((w.portfolio.equity - w.portfolio.capital) / w.portfolio.capital) * 100;
  const sign = (n: number) => (n >= 0 ? '+' : '-');
  const tickers = w.buyTickers.length ? ` (${w.buyTickers.slice(0, 10).join(', ')})` : '';

  const lines = [
    `📊 <b>Неделя ${fmtDay(w.from)}–${fmtDay(w.to)}</b> (paper)`,
    `Прогонов: ${w.runs} · дней с BUY: ${w.daysWithBuy} · BUY-сигналов: ${w.buyTickers.length}${tickers}`,
    ...setupLines(w.setups),
    `Сделки: открыто ${w.opened} · закрыто ${w.closed.length}` +
      (w.closed.length ? `, в плюс ${wins}, P&L ${sign(pnl)}${fmtUsd(Math.abs(pnl))}` : ''),
    `Счёт: ${fmtUsd(w.portfolio.equity)} (${sign(ret)}${Math.abs(ret).toFixed(1)}%) · кэш ${fmtUsd(w.portfolio.cash)} · позиций ${w.portfolio.positions} · риск ${w.portfolio.openRiskPct.toFixed(1)}% из ${w.portfolio.maxOpenRiskPct}%`,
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
