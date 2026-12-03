/** Shared test helpers: temporary config dir, fake JWTs, scripted fetch, fake keychain. All data is invented. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Auth } from '../src/core/auth.js';
import { WeightWatchers } from '../src/core/client.js';
import '../src/api/index.js';

export const EMAIL = 'member@example.test';
export const PASSWORD = 'correct horse battery staple 0000';

/** Unsigned JWT-shaped token with an invented subject. `expiresInSec` may be negative. */
export function fakeJwt({ sub = 'member-0001', expiresInSec = 3600 } = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'none' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + expiresInSec, n: Math.random() })}.sig`;
}

export function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ww-test-'));
}

export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Redirect response of the OAuth authorize step carrying an id_token. */
export const authorizeRedirect = (jwt) =>
  new Response(null, { status: 302, headers: { location: `https://cmx.weightwatchers.de/auth#id_token=${jwt}&state=x` } });

/**
 * Scripted fetch: `handlers` is a list of [predicate(url, init), responder(url, init, call)]; the first
 * match wins. Records every call in `calls`.
 */
export function scriptedFetch(handlers) {
  const calls = [];
  const fn = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.href);
    const call = { url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body, redirect: init.redirect, n: calls.length };
    calls.push(call);
    for (const [match, respond] of handlers) {
      if (match(url, init, call)) return respond(url, init, call);
    }
    throw new Error(`unexpected request: ${call.method} ${url.href}`);
  };
  fn.calls = calls;
  return fn;
}

export const isAuthenticate = (u) => u.pathname === '/login-apis/v1/authenticate';
export const isAuthorize = (u) => u.pathname === '/openam/oauth2/authorize';

/** Fake credential store with call log. */
export function fakeKeychain({ available = true } = {}) {
  const store = new Map();
  const log = [];
  return {
    name: 'fake keychain',
    supported: available,
    store,
    log,
    async set(email, password) {
      log.push(['set', email]);
      if (!available) throw new Error('fake keychain unavailable');
      store.set(email.toLowerCase(), password);
      return true;
    },
    async get(email) {
      log.push(['get', email]);
      return store.get(email.toLowerCase()) ?? null;
    },
    async has(email) {
      log.push(['has', email]);
      return store.has(email.toLowerCase());
    },
    async remove(email) {
      log.push(['remove', email]);
      return store.delete(email.toLowerCase());
    },
  };
}

/** Auth + client wired to a temp home, scripted fetch and fake keychain. */
export function setup({ env = {}, handlers = [], keychain = fakeKeychain(), region } = {}) {
  const home = tmpHome();
  const warnings = [];
  const fullEnv = { WW_HOME: home, ...env };
  const fetchImpl = scriptedFetch(handlers);
  const auth = new Auth({ fetchImpl, env: fullEnv, keychain, warn: (m) => warnings.push(m), region });
  const ww = new WeightWatchers({ auth, fetchImpl, env: fullEnv });
  return { home, auth, ww, fetchImpl, keychain, warnings, env: fullEnv, file: path.join(home, 'auth.json'), cleanup: () => fs.rmSync(home, { recursive: true, force: true }) };
}

/** Writes an auth.json as an earlier or the current version would. */
export function writeAuth(home, data) {
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'auth.json'), JSON.stringify(data), { mode: 0o600 });
}

export const readAuth = (home) => JSON.parse(fs.readFileSync(path.join(home, 'auth.json'), 'utf8'));

/** Standard happy-path login handlers. */
export function loginHandlers({ jwt = fakeJwt(), tokenId = 'session-token-1' } = {}) {
  return [
    [isAuthenticate, () => json({ data: { tokenId } })],
    [isAuthorize, () => authorizeRedirect(jwt)],
  ];
}

/** Anonymised response or request sample from test/fixtures/ (invented IDs and values). */
export const fixture = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

/** Route for scriptedFetch: method and exact pathname (and optionally host). */
export const on = (method, pathname, respond, host) => [
  (u, init) => (init.method ?? 'GET') === method && u.pathname === pathname && (!host || u.host === host),
  respond,
];

export const API_HOST = 'api.ww.com';

/** Client with a stored sign-in (temporary WW_HOME) and a scripted fetch; `holder` is for callTool. */
export function signedIn(handlers) {
  const t = setup({ handlers });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'secret-session', jwt: fakeJwt(), memberId: 'member-0001' });
  return { ...t, holder: { get: async () => t.ww } };
}
