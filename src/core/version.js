/**
 * Package version and the User-Agent. `VERSION` is a literal (no fs access, so the core also loads in
 * edge runtimes and bundlers); test/package.test.js fails if it differs from package.json.
 * `npm version` keeps it in sync through the "version" script (scripts/sync-version.js).
 */

export const VERSION = '0.1.0';

/** A browser-like User-Agent: the WW web app endpoints are meant for browsers. */
export const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
