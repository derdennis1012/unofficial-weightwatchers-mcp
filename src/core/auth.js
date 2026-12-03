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
 * written to auth.json.
 *
 * Stored in $WW_HOME (default ~/.weightwatchers), directory 700, auth.json 600.
 * Tokens, passwords and health values are never logged.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_REGION, authFile, configDir, normalizeRegion } from './config.js';
import { createKeychain } from './keychain.js';
import { USER_AGENT } from './version.js';

export class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
  }
}

/** Reads `exp` and `sub` from a JWT without checking the signature. */
export function inspectJwt(jwt) {
  const parts = String(jwt ?? '').split('.');
  if (parts.length !== 3) return { jwt: false };
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return {
      jwt: true,
      expiresAt: p.exp ? new Date(p.exp * 1000) : null,
      memberId: p.sub ?? null,
    };
  } catch {
    return { jwt: false };
  }
}

const defaultWarn = (msg) => process.stderr.write(`ww: ${msg}\n`);

export class Auth {
  #env;
  #inflight = null;
  #legacyPassword = null;
  #warned = false;

  /**
   * @param {object} [o]
   * @param {typeof fetch} [o.fetchImpl]
   * @param {NodeJS.ProcessEnv} [o.env]
   * @param {ReturnType<typeof createKeychain>} [o.keychain]
   * @param {(msg: string) => void} [o.warn]  receives notices; never contains secrets
   * @param {string} [o.region]  overrides WW_REGION and the stored region
   */
  constructor({ fetchImpl = globalThis.fetch, env = process.env, keychain, warn = defaultWarn, region } = {}) {
    this.fetch = fetchImpl;
    this.#env = env;
    this.keychain = keychain ?? createKeychain();
    this.warn = warn;
    this.regionOverride = region ? normalizeRegion(region) : null;
  }

  get file() {
    return authFile(this.#env);
  }

  /** Region: explicit option, then WW_REGION, then the stored sign-in, then the default (de). */
  region() {
    if (this.regionOverride) return this.regionOverride;
    if (this.#env.WW_REGION) return normalizeRegion(this.#env.WW_REGION);
    const stored = this.load();
    return normalizeRegion(stored?.region ?? stored?.tld ?? DEFAULT_REGION);
  }

  /**
   * Reads auth.json. Files written by earlier versions may contain a plaintext `password`. Reading
   * never changes the file: the field is dropped from the returned data, a notice is issued, and
   * the password is offered to the system credential store before the next write (see
   * #migrateLegacy). Every write omits the field.
   */
  load() {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return null;
    }
    if (data && typeof data === 'object' && 'password' in data) {
      const { password, ...clean } = data;
      if (typeof password === 'string' && password) this.#legacyPassword = password;
      this.#notifyLegacy();
      return clean;
    }
    return data;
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

  #write(data) {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(dir, 0o700); // mkdir leaves an existing directory as it was
    } catch {
      // not supported on this platform
    }
    const tmp = `${this.file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try {
      fs.chmodSync(this.file, 0o600);
    } catch {
      // not supported on this platform
    }
  }

  /** Writes auth.json (never a password field). */
  save(data) {
    const { password: _password, ...clean } = data;
    this.#write(clean);
    return this.file;
  }

  /** Removes the stored session; with `keychain` also the stored password. */
  async logout({ keychain = false } = {}) {
    const stored = this.load();
    try {
      fs.rmSync(this.file, { force: true });
    } catch {
      // already gone
    }
    if (keychain && stored?.email) await this.keychain.remove(stored.email);
    return { removedSession: Boolean(stored) };
  }

  /* ------------------------------------------------------------- protocol */

  /** Step 1: password for tokenId. The password does not leave this function. */
  async authenticate(email, password, region = this.region()) {
    const res = await this.fetch(`https://auth.weightwatchers.${region}/login-apis/v1/authenticate`, {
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
      throw new AuthError(
        `Sign-in failed (HTTP ${res.status}).${detail} Check e-mail, password and region (${region}).`.replace(/\s+/g, ' ')
      );
    }
    const data = await res.json();
    const tokenId = data?.data?.tokenId ?? data?.tokenId;
    if (!tokenId) throw new AuthError('The sign-in response has no tokenId. The WW API may have changed.');
    return tokenId;
  }

  /** Step 2: tokenId for a fresh JWT. Repeatable as long as the session lives. */
  async fetchJwt(tokenId, region = this.region()) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const url =
      `https://auth.weightwatchers.${region}/openam/oauth2/authorize` +
      `?response_type=id_token&client_id=webCMX&scope=${encodeURIComponent('openid session')}` +
      `&redirect_uri=${encodeURIComponent(`https://cmx.weightwatchers.${region}/auth`)}&nonce=${nonce}`;
    const res = await this.fetch(url, {
      redirect: 'manual',
      headers: { cookie: `wwAuth2=${tokenId}`, 'user-agent': USER_AGENT },
    });
    const location = res.headers.get('location');
    if (res.status !== 302 || !location) {
      throw new AuthError(`Token request failed (HTTP ${res.status}). The session has probably expired.`);
    }
    const params = new URLSearchParams(location.split('#')[1] ?? '');
    const idToken = params.get('id_token');
    if (!idToken) {
      const reason = params.get('error_description') ?? params.get('error') ?? 'no id_token in the response';
      throw new AuthError(`No id_token received: ${String(reason).slice(0, 120)}`);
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
    this.save({
      ...(this.load() ?? {}),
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

  /** A valid JWT: from auth.json, else renewed from the session, else (if possible) a new sign-in. */
  token({ force = false } = {}) {
    this.#inflight ??= this.#token(force).finally(() => {
      this.#inflight = null;
    });
    return this.#inflight;
  }

  async #token(force) {
    const stored = this.load();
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
        throw new AuthError(
          `${reason} Sign in again with "ww login" (or the ww_login tool). To renew unattended, ` +
            'set WW_EMAIL and WW_PASSWORD, or run "ww login --save-password" to use the system credential store.'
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
      if (!(err instanceof AuthError)) throw err;
      return relogin('The WW session has expired.');
    }
    const info = inspectJwt(jwt);
    this.save({
      ...stored,
      jwt,
      memberId: info.memberId ?? stored.memberId ?? null,
      jwtExpiresAt: info.expiresAt?.toISOString() ?? null,
    });
    return jwt;
  }

  /** Sign-in state for `ww status` and the ww_status tool. Never contains a token or password. */
  async status() {
    const stored = this.load();
    const region = this.region();
    const base = { region, file: this.file, keychain: { name: this.keychain.name, supported: this.keychain.supported } };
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

export { configDir };
