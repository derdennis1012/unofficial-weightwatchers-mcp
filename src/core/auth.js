/**
 * Sign-in to WeightWatchers.
 *
 * Two steps, both on auth.weightwatchers.<region>:
 *   1. POST /login-apis/v1/authenticate  {username, password}  -> data.tokenId
 *   2. GET  /openam/oauth2/authorize?response_type=id_token&client_id=webCMX...
 *      with cookie wwAuth2=<tokenId>  -> 302, the id_token (JWT) is in the Location fragment
 *
 * The JWT is short-lived. The tokenId from step 1 lasts a few hours, so it is stored and the JWT is
 * renewed from it. When the session itself expires, a new sign-in is needed. For unattended use the
 * password can come from the environment (WW_EMAIL + WW_PASSWORD, for servers) or from the
 * operating system's credential store (desktop); the environment wins. The password is never
 * written to the session storage.
 *
 * Where the session lives is up to a `storage` object (./storage.js): memory, a file ($WW_HOME, the
 * default of the Node entry point) or your own database. This module uses no node modules.
 * Tokens, passwords and health values are never logged.
 */

import { DEFAULT_REGION, normalizeRegion } from './config.js';
import { MemoryStorage, assertStorage } from './storage.js';
import { WWAuthError } from './errors.js';
import { fetchChecked } from './net.js';
import { USER_AGENT } from './version.js';

/** Earlier name of WWAuthError. */
export { WWAuthError, WWAuthError as AuthError };

/** Credential store that stores nothing: used when the caller gives no keychain (library use). */
export const NO_KEYCHAIN = Object.freeze({
  name: 'none',
  supported: false,
  async get() {
    return null;
  },
  async has() {
    return false;
  },
  async set() {
    throw new Error('No credential store configured. Pass a `keychain` option, or keep the password out of the process and use a session storage.');
  },
  async remove() {
    return false;
  },
});

const hex = (n) => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

function decodeBase64Url(part) {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Reads `exp` and `sub` from a JWT without checking the signature. */
export function inspectJwt(jwt) {
  const parts = String(jwt ?? '').split('.');
  if (parts.length !== 3) return { jwt: false };
  try {
    const p = JSON.parse(decodeBase64Url(parts[1]));
    return {
      jwt: true,
      expiresAt: p.exp ? new Date(p.exp * 1000) : null,
      memberId: p.sub ?? null,
    };
  } catch {
    return { jwt: false };
  }
}

const defaultWarn = (msg) => globalThis.console?.warn?.(`ww: ${msg}`);

export class Auth {
  #env;
  #inflight = null;
  #legacyPassword = null;
  #warned = false;
  #cache = null;
  #hydrated = false;

  /**
   * @param {object} [o]
   * @param {typeof fetch} [o.fetchImpl]
   * @param {NodeJS.ProcessEnv} [o.env]  WW_REGION, WW_EMAIL and WW_PASSWORD are read from here
   * @param {{get(email:string):Promise<string|null>, has(email:string):Promise<boolean>, set(email:string,password:string):Promise<unknown>, remove(email:string):Promise<unknown>, name?:string, supported?:boolean}} [o.keychain]
   * @param {(msg: string) => void} [o.warn]  receives notices; never contains secrets
   * @param {string} [o.region]  overrides WW_REGION and the stored region
   * @param {import('./storage.js').MemoryStorage} [o.storage]  session storage, default MemoryStorage
   * @param {(session: object) => void|Promise<void>} [o.onSessionChange]  called after every sign-in and token renewal with the session that was stored
   */
  constructor({ fetchImpl, env = globalThis.process?.env ?? {}, keychain, warn = defaultWarn, region, storage, onSessionChange } = {}) {
    this.fetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.#env = env;
    this.keychain = keychain ?? NO_KEYCHAIN;
    this.warn = warn;
    this.regionOverride = region ? normalizeRegion(region) : null;
    this.storage = assertStorage(storage ?? new MemoryStorage());
    this.onSessionChange = onSessionChange ?? null;
  }

  /**
   * Reads the stored session from the storage into memory. Storages that answer synchronously
   * (memory, file) are re-read every time; asynchronous ones once per instance, unless `force`.
   */
  async sync({ force = false } = {}) {
    if (this.storage.sync || force || !this.#hydrated) {
      this.#setCache(await this.storage.load());
      this.#hydrated = true;
    }
    return this.#cache;
  }

  #setCache(data) {
    if (data && typeof data === 'object' && 'password' in data) {
      const { password, ...clean } = data;
      if (typeof password === 'string' && password) this.#legacyPassword = password;
      this.#notifyLegacy();
      data = clean;
    }
    this.#cache = data ?? null;
  }

  /** Region: explicit option, then WW_REGION, then the stored sign-in, then the default (de). */
  region() {
    if (this.regionOverride) return this.regionOverride;
    if (this.#env.WW_REGION) return normalizeRegion(this.#env.WW_REGION);
    const stored = this.load();
    return normalizeRegion(stored?.region ?? stored?.tld ?? DEFAULT_REGION);
  }

  /**
   * The session as last read. For synchronous storages this reads the storage; for asynchronous
   * ones it returns what `sync()` loaded (the client calls it before every request).
   * Files written by earlier versions may contain a plaintext `password`. Reading never changes the
   * file: the field is dropped from the returned data, a notice is issued, and the password is
   * offered to the system credential store before the next write (see #migrateLegacy). Every write
   * omits the field.
   */
  load() {
    if (this.storage.sync) {
      this.#setCache(this.storage.load());
      this.#hydrated = true;
    }
    return this.#cache;
  }

  #notifyLegacy() {
    if (this.#warned) return;
    this.#warned = true;
    this.warn(
      'auth.json contains a plaintext password from an older version. It is no longer used from the file and is dropped ' +
        'the next time the file is written. It is moved to the system credential store when possible; ' +
        'otherwise provide it with WW_PASSWORD or sign in again.'
    );
  }

  /** Moves a legacy plaintext password into the credential store (once, if no entry exists yet). */
  async #migrateLegacy(stored) {
    const password = this.#legacyPassword;
    if (!password || !stored?.email) return;
    try {
      if (!(await this.keychain.has(stored.email))) await this.keychain.set(stored.email, password);
      this.#legacyPassword = null;
    } catch {
      // keep it in memory for this process only
    }
  }

  /** Stores the session (never a password field) and notifies `onSessionChange`. */
  async save(data) {
    const { password: _password, ...clean } = data;
    this.#cache = clean;
    const written = this.storage.save(JSON.parse(JSON.stringify(clean))); // the write itself starts synchronously
    await written;
    if (this.onSessionChange) await this.onSessionChange({ ...clean });
    return this.storage.label ?? null;
  }

  /** The session without the short-lived JWT: what you keep in your database to resume later. */
  async session() {
    const s = await this.sync();
    if (!s) return null;
    const { jwt: _jwt, ...rest } = s;
    return rest;
  }

  /** Removes the stored session; with `keychain` also the stored password. */
  async logout({ keychain = false } = {}) {
    const stored = await this.sync();
    if (typeof this.storage.clear === 'function') await this.storage.clear();
    else await this.storage.save(null);
    this.#cache = null;
    if (keychain && stored?.email) await this.keychain.remove(stored.email);
    return { removedSession: Boolean(stored) };
  }

  /* ------------------------------------------------------------- protocol */

  /** Step 1: password for tokenId. The password does not leave this function. */
  async authenticate(email, password, region = this.region()) {
    const res = await fetchChecked(this.fetch, `https://auth.weightwatchers.${region}/login-apis/v1/authenticate`, {
      method: 'POST',
      redirect: 'error', // never replay the credentials to a redirect target
      headers: { 'content-type': 'application/json', 'user-agent': USER_AGENT },
      body: JSON.stringify({ username: email, password, rememberMe: true, usernameEncoded: false, retry: false }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        const m = (await res.json())?.message;
        if (typeof m === 'string') detail = ` ${m.slice(0, 120)}`;
      } catch {
        // no JSON body
      }
      throw new WWAuthError(
        `Sign-in failed (HTTP ${res.status}).${detail} Check e-mail, password and region (${region}).`.replace(/\s+/g, ' ')
      );
    }
    const data = await res.json();
    const tokenId = data?.data?.tokenId ?? data?.tokenId;
    if (!tokenId) throw new WWAuthError('The sign-in response has no tokenId. The WW API may have changed.');
    return tokenId;
  }

  /** Step 2: tokenId for a fresh JWT. Repeatable as long as the session lives. */
  async fetchJwt(tokenId, region = this.region()) {
    const nonce = hex(16);
    const url =
      `https://auth.weightwatchers.${region}/openam/oauth2/authorize` +
      `?response_type=id_token&client_id=webCMX&scope=${encodeURIComponent('openid session')}` +
      `&redirect_uri=${encodeURIComponent(`https://cmx.weightwatchers.${region}/auth`)}&nonce=${nonce}`;
    const res = await fetchChecked(this.fetch, url, {
      redirect: 'manual',
      headers: { cookie: `wwAuth2=${tokenId}`, 'user-agent': USER_AGENT },
    });
    const location = res.headers.get('location');
    if (res.status !== 302 || !location) {
      throw new WWAuthError(`Token request failed (HTTP ${res.status}). The session has probably expired.`);
    }
    const params = new URLSearchParams(location.split('#')[1] ?? '');
    const idToken = params.get('id_token');
    if (!idToken) {
      const reason = params.get('error_description') ?? params.get('error') ?? 'no id_token in the response';
      throw new WWAuthError(`No id_token received: ${String(reason).slice(0, 120)}`);
    }
    return idToken;
  }

  /**
   * Full sign-in. Stores the session (not the password) and returns the first JWT.
   * With `savePassword` the password goes into the system credential store, so the client can sign
   * in again unattended; this fails loudly if no store is available.
   */
  async login(email, password, { region = this.region(), savePassword = false } = {}) {
    region = normalizeRegion(region);
    const tokenId = await this.authenticate(email, password, region);
    const jwt = await this.fetchJwt(tokenId, region);
    const info = inspectJwt(jwt);
    await this.sync();
    await this.save({
      ...(this.#cache ?? {}),
      region,
      email,
      tokenId,
      jwt,
      memberId: info.memberId ?? null,
      jwtExpiresAt: info.expiresAt?.toISOString() ?? null,
      savedAt: new Date().toISOString(),
    });
    let passwordSaved = false;
    if (savePassword) {
      await this.keychain.set(email, password);
      passwordSaved = true;
    }
    return { jwt, memberId: info.memberId, expiresAt: info.expiresAt, passwordSaved, region };
  }

  /**
   * Continues a session from a stored `tokenId` (for example from your database): stores it and
   * fetches a JWT right away, so an expired session fails here with a WWAuthError.
   */
  async resume({ tokenId, region = this.region(), email, memberId }) {
    if (!tokenId || typeof tokenId !== 'string') throw new TypeError('resume: tokenId is required');
    region = normalizeRegion(region);
    const jwt = await this.fetchJwt(tokenId, region);
    const info = inspectJwt(jwt);
    await this.sync();
    await this.save({
      ...(this.#cache ?? {}),
      region,
      ...(email ? { email } : {}),
      tokenId,
      jwt,
      memberId: info.memberId ?? memberId ?? null,
      jwtExpiresAt: info.expiresAt?.toISOString() ?? null,
      savedAt: new Date().toISOString(),
    });
    return { jwt, memberId: info.memberId ?? memberId ?? null, expiresAt: info.expiresAt, region };
  }

  /**
   * Credentials for an unattended re-login: environment first (WW_PASSWORD, with WW_EMAIL or the
   * stored e-mail), then the credential store. Returns null if there are none.
   */
  async credentials(stored = this.load()) {
    const envPassword = this.#env.WW_PASSWORD;
    const email = this.#env.WW_EMAIL || stored?.email;
    if (envPassword && email) return { email, password: envPassword, source: 'env' };
    if (!email) return null;
    const fromStore = await this.keychain.get(email);
    if (fromStore) return { email, password: fromStore, source: 'keychain' };
    if (this.#legacyPassword) return { email, password: this.#legacyPassword, source: 'legacy-file' };
    return null;
  }

  /** Where an unattended re-login would get its password from, without reading it. */
  async passwordSource(stored = this.load()) {
    const email = this.#env.WW_EMAIL || stored?.email;
    if (this.#env.WW_PASSWORD && email) return 'env';
    if (email && (await this.keychain.has(email))) return 'keychain';
    return null;
  }

  /** A valid JWT: from the storage, else renewed from the session, else (if possible) a new sign-in. */
  token({ force = false } = {}) {
    this.#inflight ??= this.#token(force).finally(() => {
      this.#inflight = null;
    });
    return this.#inflight;
  }

  async #token(force) {
    const stored = await this.sync();
    const region = this.region();
    await this.#migrateLegacy(stored);
    if (!force && stored?.jwt) {
      const info = inspectJwt(stored.jwt);
      // One minute of slack so a call does not fail halfway through.
      if (info.expiresAt && info.expiresAt.getTime() - 60_000 > Date.now()) return stored.jwt;
    }

    const relogin = async (reason) => {
      const creds = await this.credentials(stored);
      if (!creds) {
        throw new WWAuthError(
          `${reason} Sign in again ("ww login" on the command line, WeightWatchers.login() in code). To renew unattended, ` +
            'set WW_EMAIL and WW_PASSWORD, or run "ww login --save-password" to use the system credential store.',
          'login_required'
        );
      }
      return (await this.login(creds.email, creds.password, { region })).jwt;
    };

    if (!stored?.tokenId) {
      return relogin(stored?.jwt ? 'The token has expired and no session is stored.' : 'Not signed in.');
    }
    let jwt;
    try {
      jwt = await this.fetchJwt(stored.tokenId, region);
    } catch (err) {
      if (!(err instanceof WWAuthError)) throw err;
      return relogin('The WW session has expired.');
    }
    const info = inspectJwt(jwt);
    await this.save({
      ...stored,
      jwt,
      memberId: info.memberId ?? stored.memberId ?? null,
      jwtExpiresAt: info.expiresAt?.toISOString() ?? null,
    });
    return jwt;
  }

  /** Sign-in state for `ww status` and the ww_status tool. Never contains a token or password. */
  async status() {
    const stored = await this.sync();
    const region = this.region();
    const base = { region, storage: this.storage.label ?? 'custom', keychain: { name: this.keychain.name, supported: this.keychain.supported } };
    if (!stored) return { loggedIn: false, ...base, passwordSource: await this.passwordSource(null) };
    const info = inspectJwt(stored.jwt);
    return {
      loggedIn: Boolean(stored.tokenId || stored.jwt),
      email: stored.email ?? null,
      memberId: stored.memberId ?? null,
      ...base,
      tokenExpiresAt: info.expiresAt?.toISOString() ?? null,
      tokenExpired: info.expiresAt ? info.expiresAt < new Date() : null,
      sessionStored: Boolean(stored.tokenId),
      passwordSource: await this.passwordSource(stored),
    };
  }
}
