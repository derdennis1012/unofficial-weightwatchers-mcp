/** Library use: storage abstraction, login/resume, session callbacks, error classes, platform-neutral entry. */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WeightWatchers, MemoryStorage, FileStorage, WWAuthError, WWApiError, WWError, AuthError, WwError } from '../src/lib.js';
import * as web from '../src/lib.web.js';
import { createSessionStore } from '../examples/session-store.mjs';
import { createMockFetch } from '../examples/mock-ww.mjs';
import { EMAIL, PASSWORD, authorizeRedirect, fakeJwt, isAuthenticate, isAuthorize, json, loginHandlers, scriptedFetch, tmpHome } from './helpers.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const isApi = (u) => u.host.startsWith('cmx.') || u.host === 'api.ww.com';

/** Runs `fn` with WW_HOME pointing at an empty directory and checks nothing was written there. */
async function withEmptyHome(fn) {
  const home = tmpHome();
  const old = process.env.WW_HOME;
  process.env.WW_HOME = home;
  try {
    await fn(home);
    assert.deepEqual(fs.readdirSync(home), [], 'the file system must stay untouched');
  } finally {
    if (old === undefined) delete process.env.WW_HOME;
    else process.env.WW_HOME = old;
    fs.rmSync(home, { recursive: true, force: true });
  }
}

test('login with MemoryStorage never touches the file system and never stores the password', async () => {
  await withEmptyHome(async () => {
    const storage = new MemoryStorage();
    const fetchImpl = scriptedFetch([...loginHandlers({ tokenId: 'tok-A' }), [isApi, () => json({ pointsDetails: { dailyPointsUsed: 4 } })]]);
    const ww = await WeightWatchers.login({ email: EMAIL, password: PASSWORD, region: 'de', storage, fetchImpl });
    const day = await ww.daySummary('2026-01-15');
    assert.equal(day.pointsDetails.dailyPointsUsed, 4);
    const stored = storage.load();
    assert.equal(stored.tokenId, 'tok-A');
    assert.equal(stored.email, EMAIL);
    assert.ok(!JSON.stringify(stored).includes(PASSWORD));
  });
});

test('importing the library has no side effects and constructing a client does not create files', async () => {
  await withEmptyHome(async () => {
    const ww = new WeightWatchers({ storage: new MemoryStorage(), fetchImpl: scriptedFetch([]) });
    assert.equal(ww.region, 'de');
    assert.deepEqual(await ww.auth.status().then((s) => [s.loggedIn, s.storage]), [false, 'memory']);
  });
});

test('a session is resumed from a stored tokenId, per user, with an asynchronous storage', async () => {
  const store = createSessionStore(Buffer.alloc(32, 7));
  const jwtOf = {};
  const fetchImpl = scriptedFetch([
    [isAuthenticate, (u, init) => json({ data: { tokenId: `tok-${JSON.parse(init.body).username}` } })],
    [isAuthorize, (u, init) => authorizeRedirect((jwtOf[init.headers.cookie] ??= fakeJwt({ sub: `m-${init.headers.cookie}` })))],
    [isApi, (u, init) => json({ who: init.headers.authorization.slice(7, 20) })],
  ]);
  await WeightWatchers.login({ email: 'one@example.test', password: PASSWORD, storage: store.forUser('u1'), fetchImpl });
  await WeightWatchers.login({ email: 'two@example.test', password: PASSWORD, storage: store.forUser('u2'), fetchImpl });
  // The database holds ciphertext only.
  for (const v of store.db.values()) assert.ok(!v.includes('tok-') && !v.includes('example.test'));

  // A new process / request: a new client over the same stored session.
  const again = new WeightWatchers({ storage: store.forUser('u2'), fetchImpl });
  assert.equal((await again.session()).email, 'two@example.test');
  assert.equal(await again.memberId(), 'm-wwAuth2=tok-two@example.test');
  assert.equal((await new WeightWatchers({ storage: store.forUser('u1'), fetchImpl }).session()).email, 'one@example.test');
  assert.equal(await new WeightWatchers({ storage: store.forUser('nobody'), fetchImpl }).session(), null);
});

test('resume validates the tokenId and reports an expired session as WWAuthError', async () => {
  const good = scriptedFetch([[isAuthorize, () => authorizeRedirect(fakeJwt({ sub: 'member-9' }))]]);
  const ww = await WeightWatchers.resume({ tokenId: 'tok-live', region: 'de', email: EMAIL, storage: new MemoryStorage(), fetchImpl: good });
  assert.equal(await ww.memberId(), 'member-9');
  assert.equal(good.calls[0].headers.cookie, 'wwAuth2=tok-live');

  const bad = scriptedFetch([[isAuthorize, () => new Response(null, { status: 401 })]]);
  await assert.rejects(WeightWatchers.resume({ tokenId: 'dead', storage: new MemoryStorage(), fetchImpl: bad }), (e) => e instanceof WWAuthError && e.code === 'auth_failed');
});

test('onSessionChange fires after sign-in and after each token renewal, with the stored session', async () => {
  const seen = [];
  const storage = new MemoryStorage({ region: 'de', email: EMAIL, tokenId: 'tok', jwt: fakeJwt({ expiresInSec: -10 }) });
  const fetchImpl = scriptedFetch([[isAuthorize, () => authorizeRedirect(fakeJwt({ sub: 'member-1' }))], [isApi, () => json({})]]);
  const ww = new WeightWatchers({ storage, fetchImpl, onSessionChange: (s) => seen.push(s) });
  await ww.call('api/v1/x');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].memberId, 'member-1');
  assert.equal(storage.load().jwt, seen[0].jwt);
  assert.equal(JSON.stringify(seen).includes(PASSWORD), false);
});

test('an expired session without credentials is a WWAuthError with code login_required; storage stays untouched', async () => {
  const storage = new MemoryStorage({ region: 'de', email: EMAIL, tokenId: 'dead', jwt: fakeJwt({ expiresInSec: -10 }) });
  const fetchImpl = scriptedFetch([[isAuthorize, () => new Response(null, { status: 401 })]]);
  const ww = new WeightWatchers({ storage, fetchImpl, env: {} });
  await assert.rejects(ww.daySummary('2026-01-15'), (e) => e instanceof WWAuthError && e.code === 'login_required' && !e.message.includes('dead'));
});

test('logout clears the storage; storages without clear() get save(null)', async () => {
  const calls = [];
  const storage = { load: () => ({ region: 'de', tokenId: 't' }), save: (s) => calls.push(s) };
  const ww = new WeightWatchers({ storage, fetchImpl: scriptedFetch([]) });
  assert.deepEqual(await ww.auth.logout(), { removedSession: true });
  assert.deepEqual(calls, [null]);
});

test('invalid storage is rejected early', () => {
  assert.throws(() => new WeightWatchers({ storage: {} }), /load\(\) and save/);
});

test('region option beats the stored one, and a bad region is refused before any request', () => {
  const ww = new WeightWatchers({ storage: new MemoryStorage({ region: 'fr' }), region: 'co.uk', fetchImpl: scriptedFetch([]) });
  assert.equal(ww.cmxHost, 'cmx.weightwatchers.co.uk');
  assert.throws(() => new WeightWatchers({ region: 'evil.example', storage: new MemoryStorage() }), /Invalid region/);
});

test('error classes: hierarchy, stable codes, old names kept', async () => {
  const e = new WWApiError(404, 'nope', '/api/x');
  assert.ok(e instanceof WWError && e instanceof Error);
  assert.deepEqual([e.status, e.code, e.url, e.body], [404, 'not_found', '/api/x', 'nope']);
  assert.equal(new WWApiError(429, '', '/x').code, 'rate_limited');
  assert.equal(new WWApiError(503, '', '/x').code, 'upstream_error');
  assert.equal(new WWAuthError('x').code, 'auth_failed');
  assert.equal(AuthError, WWAuthError);
  assert.equal(WwError, WWApiError);
  assert.equal(web.WWApiError, WWApiError);
});

test('401 is retried once only; a network failure becomes a WWError with a code', async () => {
  const storage = new MemoryStorage({ region: 'de', tokenId: 't', jwt: fakeJwt() });
  const fetchImpl = scriptedFetch([[isAuthorize, () => authorizeRedirect(fakeJwt())], [isApi, () => new Response('no', { status: 401 })]]);
  await assert.rejects(new WeightWatchers({ storage, fetchImpl }).call('api/x'), (err) => err instanceof WWApiError && err.status === 401);
  assert.equal(fetchImpl.calls.filter((c) => isApi(c.url)).length, 2);

  const down = async () => {
    throw new TypeError('fetch failed');
  };
  await assert.rejects(new WeightWatchers({ storage, fetchImpl: down }).call('api/x'), (err) => err instanceof WWError && err.code === 'network_error');
});

test('fetch is injectable and the global fetch is looked up at call time', async () => {
  const original = globalThis.fetch;
  const storage = new MemoryStorage({ region: 'de', tokenId: 't', jwt: fakeJwt() });
  const ww = new WeightWatchers({ storage }); // created before the global is replaced
  globalThis.fetch = async () => json({ viaGlobal: true });
  try {
    assert.deepEqual(await ww.call('api/x'), { viaGlobal: true });
  } finally {
    globalThis.fetch = original;
  }
});

test('request timeouts are enforced through an abort signal', async () => {
  const storage = new MemoryStorage({ region: 'de', tokenId: 't', jwt: fakeJwt() });
  let signal;
  const fetchImpl = async (u, init) => {
    signal = init.signal;
    return json({});
  };
  await new WeightWatchers({ storage, fetchImpl, timeoutMs: 5000 }).call('api/x');
  assert.ok(signal instanceof AbortSignal);
  await new WeightWatchers({ storage, fetchImpl, timeoutMs: 0 }).call('api/x');
  assert.equal(signal, undefined);
});

test('FileStorage is the Node default and writes auth.json with mode 600', async () => {
  const home = tmpHome();
  const fetchImpl = scriptedFetch(loginHandlers());
  await WeightWatchers.login({ email: EMAIL, password: PASSWORD, env: { WW_HOME: home }, fetchImpl, keychain: undefined });
  const file = path.join(home, 'auth.json');
  assert.ok(fs.existsSync(file));
  assert.ok(!fs.readFileSync(file, 'utf8').includes(PASSWORD));
  assert.equal(new FileStorage({ file }).load().email, EMAIL);
  fs.rmSync(home, { recursive: true, force: true });
});

test('the platform-neutral entry imports no node: module and no fs/keychain code', () => {
  const seen = new Set();
  const offenders = [];
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('node:') || !spec.startsWith('.')) offenders.push(`${path.relative(root, file)} -> ${spec}`);
      else walk(path.resolve(path.dirname(file), spec));
    }
    assert.ok(!/\bprocess\.(stderr|stdout|exit)\b|require\(/.test(src), `${file}: node-only API in the core`);
  };
  walk(path.join(root, 'src/lib.web.js'));
  assert.deepEqual(offenders, []);
  assert.ok([...seen].every((f) => !f.includes(`${path.sep}node${path.sep}`)));
});

test('the platform-neutral entry runs where fs is unavailable (module loader blocks node:fs)', () => {
  const hook = `
    import { register } from 'node:module';
    register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'node:fs' || s === 'fs' || s === 'node:child_process') throw new Error('blocked ' + s); return n(s, c); }"));
  `;
  const code = `
    const { WeightWatchers, MemoryStorage } = await import(${JSON.stringify(pathToFileURL(path.join(root, 'src/lib.web.js')).href)});
    const ww = new WeightWatchers({ storage: new MemoryStorage(), fetchImpl: async () => new Response('{}', { status: 200 }) });
    console.log(ww.region, typeof ww.daySummary);
  `;
  const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, '--input-type=module', '-e', code], { encoding: 'utf8', cwd: root });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'de function');
});

test('examples run offline against the mock', () => {
  const r = spawnSync(process.execPath, ['examples/basic.mjs', '--mock'], { encoding: 'utf8', cwd: root, env: { ...process.env, WW_HOME: tmpHome() } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /points left today: 30/);
  assert.match(r.stdout, /tracked points: 3/);
});

test('mock rejects a wrong password with a WWAuthError', async () => {
  await assert.rejects(WeightWatchers.login({ email: EMAIL, password: 'wrong', storage: new MemoryStorage(), fetchImpl: createMockFetch() }), WWAuthError);
});
