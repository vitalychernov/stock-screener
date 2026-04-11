import axios from 'axios';

// Finviz screener filters mapped to our strategy criteria
// These are applied server-side by Finviz before we get the list
const SCREENER_FILTERS = [
  'geo_usa',         // US-listed stocks only (FMP free tier doesn't support ADRs)
  'cap_midover',     // market cap > $2B
  'fa_pe_u20',       // P/E < 20
  'fa_pb_u3',        // P/B < 3
  'fa_roe_o10',      // ROE > 10%
  'fa_sales5years_pos', // positive revenue growth
  'sh_avgvol_o500',  // avg volume > 500K
  'sh_price_o5',     // price > $5 (avoid penny stocks)
].join(',');

const SCREENER_URL = `https://finviz.com/screener.ashx?v=111&f=${SCREENER_FILTERS}&o=-volume&r=`;

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml',
  'Accept-Language': 'en-US,en;q=0.9',
};

function parseTotalFromHtml(html: string): number | null {
  // Finviz shows total as e.g. "#1 - 20 / 234" or "Total: <b>234</b>"
  const patterns = [
    /\/ (\d+)\b/,           // "1 - 20 / 234"
    /Total:\s*<b>(\d+)<\/b>/i,
    /screener_cnt[^>]*>(\d+)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

function parseTickersFromHtml(html: string): string[] {
  const tickers: string[] = [];
  // Finviz renders tickers as: href="quote.ashx?t=TICKER&..."
  const regex = /quote\.ashx\?t=([A-Z]{1,5})&/g;
  let match;
  const seen = new Set<string>();
  while ((match = regex.exec(html)) !== null) {
    const t = match[1];
    if (!seen.has(t)) {
      seen.add(t);
      tickers.push(t);
    }
  }
  return tickers;
}

export interface FinvizScreenerResult {
  tickers: string[];
  fetchedAt: string;
  totalFound: number;
  totalAvailable: number | null;
  pages: number;
}

export async function runFinvizScreener(): Promise<FinvizScreenerResult> {
  const tickers: string[] = [];
  const rowsPerPage = 20;
  let totalAvailable: number | null = null;
  let page = 0;

  while (true) {
    const row = page * rowsPerPage + 1;
    const url = `${SCREENER_URL}${row}`;

    try {
      const res = await axios.get(url, { headers: HEADERS, timeout: 15_000 });
      const html = res.data as string;

      // Parse total on first page — determines how many pages to fetch
      if (page === 0) {
        totalAvailable = parseTotalFromHtml(html);
        if (totalAvailable !== null) {
          console.log(`[finviz] total available: ${totalAvailable}`);
        }
      }

      const pageTickers = parseTickersFromHtml(html);
      if (pageTickers.length === 0) break;

      for (const t of pageTickers) {
        if (!tickers.includes(t)) tickers.push(t);
      }

      console.log(`[finviz] page ${page + 1}: found ${pageTickers.length} tickers (total so far: ${tickers.length})`);

      // Stop if this was the last page
      if (pageTickers.length < rowsPerPage) break;
      if (totalAvailable !== null && tickers.length >= totalAvailable) break;

      page++;
      await new Promise((r) => setTimeout(r, 500));
    } catch (err: any) {
      console.warn(`[finviz] page ${page + 1} failed: ${err.message}`);
      break;
    }
  }

  return {
    tickers,
    fetchedAt: new Date().toISOString(),
    totalFound: tickers.length,
    totalAvailable,
    pages: page + 1,
  };
}
