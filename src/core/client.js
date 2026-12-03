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
import { WWApiError } from './errors.js';
import { fetchChecked } from './net.js';
import { USER_AGENT } from './version.js';

export { WWApiError as WwError };

const ACCOUNT_HOST = 'api.ww.com';

export class WeightWatchers {
  /**
   * @param {object} [o]
   * @param {string} [o.region]  WW domain suffix; default WW_REGION, the stored sign-in, or "de"
   * @param {typeof fetch} [o.fetchImpl]  default: the global fetch, looked up at call time
   * @param {Auth} [o.auth]  custom auth (tests, embedding); then storage, keychain and env are ignored
   * @param {NodeJS.ProcessEnv} [o.env]
   * @param {import('./storage.js').MemoryStorage} [o.storage]  where the session lives; default MemoryStorage
   * @param {(session: object) => void|Promise<void>} [o.onSessionChange]  after every sign-in and token renewal
   * @param {number} [o.timeoutMs]  per request, default 30000; 0 = none
   */
  constructor({ region, fetchImpl, auth, env, storage, keychain, onSessionChange, warn, timeoutMs = 30_000 } = {}) {
    this.fetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.timeoutMs = timeoutMs;
    this.auth = auth ?? new Auth({ fetchImpl: this.fetch, env, region, storage, keychain, onSessionChange, warn });
  }

  /**
   * Signs in with e-mail and password and returns a ready client. The password is used once and
   * never stored; the session goes to `storage` (default: memory).
   * @param {object} o
   * @param {string} o.email
   * @param {string} o.password
   * @param {string} [o.region]
   * @param {boolean} [o.savePassword]  Node only: store the password in the system credential store
   */
  static async login({ email, password, region, savePassword = false, ...options }) {
    if (!email || !password) throw new TypeError('login: email and password are required');
    const ww = new this({ region, ...options });
    await ww.auth.login(email, password, { region: ww.auth.regionOverride ?? undefined, savePassword });
    return ww;
  }

  /**
   * Continues a session from the `tokenId` you stored earlier (see `ww.session()`). Throws a
   * WWAuthError if the session has expired: then sign in again.
   * @param {object} o
   * @param {string} o.tokenId
   * @param {string} [o.region]
   * @param {string} [o.email]
   */
  static async resume({ tokenId, region, email, ...options }) {
    const ww = new this({ region, ...options });
    await ww.auth.resume({ tokenId, region: ww.auth.regionOverride ?? undefined, email });
    return ww;
  }

  /** Session data to keep in your own storage: { region, email, tokenId, memberId, ... } without the JWT. Treat it like a password. */
  session() {
    return this.auth.session();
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
    await this.auth.sync();
    const url = this.resolveUrl(path);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }

    const token = await this.auth.token();
    const res = await fetchChecked(this.fetch, url, {
      ...(this.timeoutMs > 0 && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(this.timeoutMs) } : {}),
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
    if (!res.ok) throw new WWApiError(res.status, text, url.pathname);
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
    const stored = await this.auth.sync();
    if (stored?.memberId) return stored.memberId;
    await this.auth.token();
    return this.auth.load()?.memberId ?? null;
  }
}
