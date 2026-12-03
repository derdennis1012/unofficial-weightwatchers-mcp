/**
 * Paths and settings shared by the core modules. Everything is read at call time, so tests and
 * embedding code can change WW_HOME / WW_REGION without re-importing modules.
 */

import os from 'node:os';
import path from 'node:path';

export const DEFAULT_REGION = 'de';
export const KEYCHAIN_SERVICE = 'unofficial-weightwatchers-mcp';

/** Config directory: $WW_HOME or ~/.weightwatchers. */
export function configDir(env = process.env) {
  return env.WW_HOME || path.join(os.homedir(), '.weightwatchers');
}

export function authFile(env = process.env) {
  return path.join(configDir(env), 'auth.json');
}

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
