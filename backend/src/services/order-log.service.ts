import { OrderRecord } from '../types';
import { loadFunnelFromDb, saveFunnelEntryToDb } from '../data/funnel-db';
import { loadFunnelFromFile, saveFunnelEntryToFile } from '../data/funnel-file';

const useDb = !!process.env.DATABASE_URL;

const load = () => (useDb ? loadFunnelFromDb() : Promise.resolve(loadFunnelFromFile()));

// Orders live inside the funnel entry of the evening that produced the signal
export async function recordOrders(date: string, orders: OrderRecord[]): Promise<void> {
  try {
    const entry = (await load()).find((e) => e.date === date);
    if (!entry) return;
    entry.orders = [...(entry.orders ?? []).filter((o) => o.status !== 'PENDING' && !orders.some((n) => n.ticker === o.ticker)), ...orders];
    await (useDb ? saveFunnelEntryToDb(entry) : saveFunnelEntryToFile(entry));
  } catch (err: any) {
    console.error('[orders] Record failed:', err.message);
  }
}

// Settles the latest still pending order of the ticker (filled, skipped or expired)
export async function resolveOrder(ticker: string, patch: Partial<OrderRecord>): Promise<void> {
  try {
    const entry = (await load()).reverse().find((e) => e.orders?.some((o) => o.ticker === ticker && o.status === 'PENDING'));
    if (!entry) return;
    const order = entry.orders!.find((o) => o.ticker === ticker && o.status === 'PENDING')!;
    Object.assign(order, patch);
    await (useDb ? saveFunnelEntryToDb(entry) : saveFunnelEntryToFile(entry));
  } catch (err: any) {
    console.error('[orders] Resolve failed:', err.message);
  }
}
