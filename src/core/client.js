/**
 * Client for the unofficial WeightWatchers web API.
 *
 * Two hosts:
 *   cmx.weightwatchers.<region>/api/...   tracking, foods, recipes
 *   api.ww.com/...                        account and settings
 *
 * `~` in a path stands for the signed-in member. This file holds the transport (`call`); the
 * methods for each area (diary, foods, recipes, meals, water, activity, ...) are installed onto the
 * prototype by ../api/*.js, so new areas are added as new modules there.
 * Import `../api/index.js` (or the package entry `src/lib.js`) to get the complete class.
 */

import { Auth } from './auth.js';
import { USER_AGENT } from './version.js';

export class WwError extends Error {
  constructor(status, body, url) {
    super(`HTTP ${status} from ${url}${body ? `: ${String(body).slice(0, 200)}` : ''}`);
    this.name = 'WwError';
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

const ACCOUNT_HOST = 'api.ww.com';

export class WeightWatchers {
  /**
   * @param {object} [o]
   * @param {string} [o.region]  WW domain suffix; default WW_REGION, the stored sign-in, or "de"
   * @param {typeof fetch} [o.fetchImpl]
   * @param {Auth} [o.auth]  custom auth (tests, embedding)
   * @param {NodeJS.ProcessEnv} [o.env]
   */
  constructor({ region, fetchImpl = globalThis.fetch, auth, env = process.env } = {}) {
    this.fetch = fetchImpl;
    this.auth = auth ?? new Auth({ fetchImpl, env, region });
  }

  get region() {
    return this.auth.region();
  }

  get cmxHost() {
    return `cmx.weightwatchers.${this.region}`;
  }

  /**
   * Raw call. `path` is relative to the cmx host (leading slash optional) or a full https URL on
   * the cmx or api.ww.com host. Any other host is refused, so the bearer token cannot be sent
   * somewhere else.
   */
  async call(path, { method = 'GET', body, query, retry = true } = {}) {
    const url = this.resolveUrl(path);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }

    const token = await this.auth.token();
    const res = await this.fetch(url, {
      method,
      redirect: 'error', // never forward the bearer token to a redirect target
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        'user-agent': USER_AGENT,
        'x-client-timestamp': new Date().toISOString(),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    // Expired JWT: renew once and repeat the call.
    if (res.status === 401 && retry) {
      await this.auth.token({ force: true });
      return this.call(path, { method, body, query, retry: false });
    }

    const text = await res.text();
    if (!res.ok) throw new WwError(res.status, text, url.pathname);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  /** Validated URL for a path or a full URL. */
  resolveUrl(path) {
    const raw = String(path ?? '');
    const url = /^https?:\/\//i.test(raw) ? new URL(raw) : new URL(`https://${this.cmxHost}/${raw.replace(/^\/+/, '')}`);
    if (url.protocol !== 'https:' || (url.host !== this.cmxHost && url.host !== ACCOUNT_HOST) || url.username || url.password) {
      throw new Error(`Refusing to call ${url.host}: only ${this.cmxHost} and ${ACCOUNT_HOST} are allowed.`);
    }
    return url;
  }

  /** Member ID from the JWT (stored after sign-in). */
  async memberId() {
    const stored = this.auth.load();
    if (stored?.memberId) return stored.memberId;
    await this.auth.token();
    return this.auth.load()?.memberId ?? null;
  }
}
