// Approximate trailing P/E medians by sector (updated periodically)
// Source: typical S&P 500 sector averages
export const SECTOR_PE_MEDIANS: Record<string, number> = {
  'Technology':             28,
  'Semiconductors':         25,
  'Software':               32,
  'Healthcare':             22,
  'Biotechnology':          30,
  'Pharmaceuticals':        18,
  'Financial':              14,
  'Banks':                  12,
  'Insurance':              13,
  'Consumer':               24,
  'Consumer Cyclical':      24,
  'Consumer Defensive':     22,
  'Communication':          20,
  'Energy':                 12,
  'Industrials':            21,
  'Materials':              18,
  'Utilities':              17,
  'Real Estate':            35,
  'Unknown':                20,
};

export function getSectorPeMedian(sector: string): number {
  // Try exact match first, then partial
  if (SECTOR_PE_MEDIANS[sector]) return SECTOR_PE_MEDIANS[sector];
  const key = Object.keys(SECTOR_PE_MEDIANS).find(k =>
    sector.toLowerCase().includes(k.toLowerCase()) ||
    k.toLowerCase().includes(sector.toLowerCase())
  );
  return key ? SECTOR_PE_MEDIANS[key] : SECTOR_PE_MEDIANS['Unknown'];
}
