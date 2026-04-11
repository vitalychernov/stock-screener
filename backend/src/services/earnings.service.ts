import axios from 'axios';

const FINNHUB_BASE = 'https://finnhub.io/api/v1';

// Cache per ticker — TTL 6h (earnings dates change rarely intra-day)
const earningsCache = new Map<string, { nearEarnings: boolean; earningsDate: string | null; fetchedAt: number }>();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Returns true if the ticker has an earnings report within the next `windowDays` calendar days.
 * Uses Finnhub earnings calendar endpoint (free tier).
 * Falls back to false (allow entry) on any error.
 */
export async function isNearEarnings(
  ticker: string,
  apiKey: string,
  windowDays = 7,
): Promise<{ nearEarnings: boolean; earningsDate: string | null }> {
  const cached = earningsCache.get(ticker);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { nearEarnings: cached.nearEarnings, earningsDate: cached.earningsDate };
  }

  try {
    const today = new Date();
    const from  = today.toISOString().split('T')[0];
    const to    = new Date(today.getTime() + windowDays * 24 * 60 * 60 * 1000)
      .toISOString().split('T')[0];

    const res = await axios.get(`${FINNHUB_BASE}/calendar/earnings`, {
      params: { token: apiKey, from, to, symbol: ticker },
      timeout: 8_000,
    });

    const events: { date: string; symbol: string }[] = res.data?.earningsCalendar ?? [];
    const hit = events.find((e) => e.symbol === ticker);

    const result = {
      nearEarnings: !!hit,
      earningsDate: hit?.date ?? null,
      fetchedAt: Date.now(),
    };
    earningsCache.set(ticker, result);
    return result;
  } catch {
    // Don't block entry on API failures
    return { nearEarnings: false, earningsDate: null };
  }
}
