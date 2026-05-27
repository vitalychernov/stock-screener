// Finviz closed free data access (export requires Elite subscription, SPA no longer has
// server-rendered ticker tables). Using a curated static universe instead.
// Our pipeline applies the full quality screen (passesScreen + scoring) on every run.

// ~50 high-quality US large/mid cap stocks across all sectors.
const STATIC_UNIVERSE: string[] = [
  // Technology
  'AAPL', 'MSFT', 'NVDA', 'AVGO', 'ADBE', 'CRM', 'NOW', 'INTU', 'CDNS', 'SNPS',
  'KLAC', 'ANET', 'PANW', 'CRWD', 'DDOG', 'FICO', 'MPWR', 'NET', 'FTNT',
  // Communication / Internet
  'GOOGL', 'META', 'NFLX', 'MELI', 'TTD',
  // Financials
  'V', 'MA', 'SPGI', 'MCO', 'MSCI', 'ICE',
  // Healthcare / Life Sciences
  'TMO', 'IDXX', 'ISRG', 'EW', 'VEEV', 'IQVIA', 'RMD',
  // Consumer
  'NKE', 'LULU', 'COST', 'MNST', 'TJX',
  // Industrials / Other
  'AXON', 'CPRT', 'ODFL', 'ROP', 'WST',
];

export interface FinvizScreenerResult {
  tickers: string[];
  fetchedAt: string;
  totalFound: number;
  totalAvailable: number | null;
  pages: number;
}

export async function runFinvizScreener(): Promise<FinvizScreenerResult> {
  console.log(`[screener] Using static universe of ${STATIC_UNIVERSE.length} candidates`);
  return {
    tickers: [...STATIC_UNIVERSE],
    fetchedAt: new Date().toISOString(),
    totalFound: STATIC_UNIVERSE.length,
    totalAvailable: STATIC_UNIVERSE.length,
    pages: 1,
  };
}
