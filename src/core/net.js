/** fetch wrapper: clear errors for the two ways a request can fail before there is a response. */

import { WWError } from './errors.js';

/** True in a page (window + document); false in Node, Deno, Bun and workers. */
export function isBrowserPage() {
  return typeof globalThis.window === 'object' && typeof globalThis.window?.document === 'object';
}

/**
 * Calls `fetchImpl`. In a browser page the WW API cannot be reached (it sends no CORS headers, and
 * browsers hide the redirect the sign-in needs), so a network failure there is reported as such,
 * with the way out. Elsewhere network errors are wrapped with a stable code.
 */
export async function fetchChecked(fetchImpl, url, init) {
  try {
    return await fetchImpl(url, init);
  } catch (err) {
    if (err instanceof WWError) throw err;
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new WWError('The request to WeightWatchers timed out.', 'timeout');
    if (isBrowserPage()) {
      throw new WWError(
        'The browser blocked the request: the WeightWatchers API does not allow cross-origin calls (no CORS). ' +
          'Call it from your own backend, or through "ww serve" (docs/library.md#browser).',
        'cors_blocked'
      );
    }
    throw new WWError(`Network error talking to WeightWatchers: ${err?.message ?? err}`, 'network_error');
  }
}
