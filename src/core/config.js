/**
 * Settings shared by the core modules (regions, dates). No node modules, so the core loads anywhere.
 * The config directory (WW_HOME) lives in ../node/paths.js.
 */

export const DEFAULT_REGION = 'de';
export const KEYCHAIN_SERVICE = 'unofficial-weightwatchers-mcp';

/**
 * Markets whose weightwatchers.<region> domain belongs to WW. Region = domain suffix of the WW sites
 * (auth.weightwatchers.<region>, cmx.weightwatchers.<region>). A fixed list instead of a pattern, so
 * the value can never send the password or token to a domain somebody else registered (for example
 * weightwatchers.co.de). Only "de" is tested against the live API; the others resolve to the same WW
 * infrastructure (DNS) but are experimental. Add a market only after checking its DNS and registrant.
 */
export const REGIONS = Object.freeze(['de', 'com', 'co.uk', 'fr', 'nl', 'be', 'ch', 'com.au', 'ca']);

export function normalizeRegion(value) {
  const region = String(value ?? '').trim().toLowerCase();
  if (!REGIONS.includes(region)) {
    throw new Error(`Invalid region "${region}". Supported regions: ${REGIONS.join(', ')} (only de is tested).`);
  }
  return region;
}

/** Local calendar date as YYYY-MM-DD (not UTC: "today" is the user's today). */
export function today(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
