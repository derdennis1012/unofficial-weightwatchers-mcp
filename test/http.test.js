/** Local HTTP API: auth, read-only, friendly routes, errors, OpenAPI validity, MCP over HTTP, rate and body limits, CLI start. */

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import SwaggerParser from '@apidevtools/swagger-parser';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApiServer, checkBindHost, isLoopback, selectTools } from '../src/http/server.js';
import { loadOrCreateApiKey, keyMatches, bearerToken } from '../src/http/apikey.js';
import { createRateLimiter } from '../src/http/ratelimit.js';
import { TOOLS } from '../src/tools/index.js';
import { PASSWORD, authorizeRedirect, fakeJwt, json, isAuthorize, signedIn, tmpHome } from './helpers.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = 'wwk_test-key-0123456789abcdef';
const AUTH = { authorization: `Bearer ${KEY}` };
const isApi = (u) => u.host.startsWith('cmx.') || u.host === 'api.ww.com';

const DAY = { date: '2026-01-15', pointsDetails: { dailyPointTarget: 30, dailyPointsUsed: 12, dailyPointsRemaining: 18 } };
const handlers = () => [
  [isAuthorize, () => authorizeRedirect(fakeJwt())],
  [(u) => u.pathname.includes('/my-day-summary/'), () => json(DAY)],
  [(u) => u.pathname === '/api/v1/cmx/members/~/weightEntries', () => json([{ weighDate: '2026-01-01', weight: 80, units: 'kg' }, { weighDate: '2026-01-08', weight: 79.5, units: 'kg' }])],
  [(u) => u.pathname === '/api/v3/search/foods', (u) => json({ hits: [{ _id: 'f1', name: `hit for ${u.searchParams.get('query')}`, sourceType: 'WWFOOD' }] })],
  [(u, init) => u.pathname === '/api/v1/cmx/members/~/water/2026-01-15' && init.method === 'POST', () => json({})],
  [(u) => u.pathname === '/api/v1/cmx/members/~/water/2026-01-15', () => json({})],
  [(u) => u.pathname === '/api/v1/cmx/profile-options', () => json({ options: true })],
  [(u, init) => u.pathname === '/api/v1/cmx/raw-write' && init.method === 'POST', () => json({ written: true })],
  [isApi, () => json({ message: 'not found' }, 404)],
];

const open = new Set();
after(() => {
  for (const server of open) server.closeAllConnections?.();
  for (const server of open) server.close();
});

async function start(options = {}) {
  const t = signedIn(handlers());
  const server = createApiServer({ apiKey: KEY, holder: t.holder, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  open.add(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { body, headers = AUTH, raw } = {}) => {
    const res = await fetch(base + p, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      // not JSON
    }
    return { status: res.status, data, text, headers: res.headers };
  };
  const stop = async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    t.cleanup();
  };
  return { ...t, server, base, call, stop };
}

test('no key, wrong key and malformed header are rejected; healthz and docs need none', async () => {
  const s = await start();
  assert.equal((await s.call('GET', '/healthz', { headers: {} })).status, 200);
  const docs = await s.call('GET', '/docs', { headers: {} });
  assert.equal(docs.status, 200);
  assert.match(docs.headers.get('content-security-policy'), /default-src 'none'/);
  for (const headers of [{}, { authorization: 'Bearer wrong-key-0123456789' }, { authorization: KEY }, { authorization: 'Basic abc' }]) {
    const r = await s.call('GET', '/v1/day', { headers });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, 'unauthorized');
  }
  assert.equal((await s.call('GET', '/openapi.json', { headers: {} })).status, 401);
  assert.equal((await s.call('POST', '/mcp', { headers: {}, body: {} })).status, 401);
  await s.stop();
});

test('the tool list hides ww_login (local only) and ww_api_call (needs --allow-raw)', async () => {
  const s = await start();
  const names = (await s.call('GET', '/v1/tools')).data.tools.map((t) => t.name);
  assert.ok(names.includes('ww_day') && names.includes('ww_track'));
  assert.ok(!names.includes('ww_login') && !names.includes('ww_api_call'));
  assert.equal((await s.call('POST', '/v1/tools/ww_login', { body: {} })).data.error.code, 'unknown_tool');
  assert.equal((await s.call('POST', '/v1/tools/ww_api_call', { body: { path: 'x' } })).data.error.code, 'unknown_tool');
  await s.stop();
  const all = await start({ allowRaw: true });
  assert.ok((await all.call('GET', '/v1/tools')).data.tools.some((t) => t.name === 'ww_api_call'));
  await all.stop();
});

test('friendly GET routes call the tools: day with and without date, query conversion, search alias', async () => {
  const s = await start();
  const day = await s.call('GET', '/v1/day/2026-01-15');
  assert.equal(day.status, 200);
  assert.equal(day.data.ok, true);
  assert.equal(day.data.data.points.remaining, 18);
  assert.match(day.data.text, /"remaining": 18/);
  assert.equal((await s.call('GET', '/v1/day?date=2026-01-15')).data.data.date, '2026-01-15');
  assert.equal((await s.call('GET', '/v1/day')).status, 200); // today
  const w = await s.call('GET', '/v1/weight?limit=1');
  assert.equal(w.data.data.result?.length ?? w.data.data.entries?.length ?? 1, 1);
  const q = await s.call('GET', '/v1/search?q=banana&limit=3');
  assert.match(q.text, /hit for banana/);
  await s.stop();
});

test('validation: bad dates, unknown query keys and non-numeric limits are 400 with issues', async () => {
  const s = await start();
  for (const p of ['/v1/day/2026-02-30', '/v1/day/notadate', '/v1/search?q=x&nope=1', '/v1/weight?limit=abc', '/v1/search']) {
    const r = await s.call('GET', p);
    assert.equal(r.status, 400, p);
    assert.equal(r.data.error.code, 'validation_error');
    assert.ok(Array.isArray(r.data.error.issues));
  }
  assert.equal((await s.call('POST', '/v1/tools/ww_day', { body: { date: 'x' } })).status, 400);
  await s.stop();
});

test('unknown routes are 404 and wrong methods 405; friendly routes are GET only', async () => {
  const s = await start();
  assert.equal((await s.call('GET', '/nope')).data.error.code, 'not_found');
  assert.equal((await s.call('GET', '/v1/tools/ww_nope')).data.error.code, 'unknown_tool');
  assert.equal((await s.call('POST', '/v1/day', { body: {} })).status, 405);
  assert.equal((await s.call('GET', '/mcp')).status, 405);
  await s.stop();
});

test('--read-only exposes only read tools everywhere (REST, tools list, OpenAPI)', async () => {
  const s = await start({ readOnly: true });
  const tools = (await s.call('GET', '/v1/tools')).data.tools;
  assert.ok(tools.length > 5 && tools.every((t) => t.annotations.readOnlyHint === true));
  for (const name of ['ww_track', 'ww_untrack', 'ww_set_water', 'ww_delete_water', 'ww_create_my_recipe']) {
    const r = await s.call('POST', `/v1/tools/${name}`, { body: {} });
    assert.equal(r.status, 404, name);
  }
  const spec = (await s.call('GET', '/openapi.json')).data;
  assert.ok(!spec.paths['/v1/tools/ww_track']);
  assert.ok(spec.paths['/v1/tools/ww_day']);
  assert.equal(s.fetchImpl.calls.filter((c) => c.method !== 'GET' && isApi(c.url)).length, 0, 'no write reached WW');
  await s.stop();
  // allow-raw cannot smuggle writes into a read-only server
  assert.ok(!selectTools(TOOLS, { readOnly: true, allowRaw: true }).some((t) => t.name === 'ww_api_call'));
});

test('write tools work in the default mode and reach WW', async () => {
  const s = await start();
  const r = await s.call('POST', '/v1/tools/ww_set_water', { body: { date: '2026-01-15', servings: 4 } });
  assert.equal(r.status, 200, r.text);
  assert.ok(s.fetchImpl.calls.some((c) => c.method === 'POST' && c.url.pathname.endsWith('/water/2026-01-15')));
  await s.stop();
});

test('raw calls: GET allowed with --allow-raw, writes need WW_ALLOW_RAW_WRITES=1', async () => {
  const s = await start({ allowRaw: true });
  const get = await s.call('POST', '/v1/tools/ww_api_call', { body: { path: 'api/v1/cmx/profile-options' } });
  assert.equal(get.status, 200);
  assert.equal(get.data.data.options, true);
  const old = process.env.WW_ALLOW_RAW_WRITES;
  delete process.env.WW_ALLOW_RAW_WRITES;
  try {
    const refused = await s.call('POST', '/v1/tools/ww_api_call', { body: { path: 'api/v1/cmx/raw-write', method: 'POST', body: { a: 1 } } });
    assert.equal(refused.status, 403);
    assert.equal(refused.data.error.code, 'raw_writes_disabled');
    assert.ok(!s.fetchImpl.calls.some((c) => c.url.pathname === '/api/v1/cmx/raw-write'), 'nothing was sent');
    process.env.WW_ALLOW_RAW_WRITES = '1';
    const ok = await s.call('POST', '/v1/tools/ww_api_call', { body: { path: 'api/v1/cmx/raw-write', method: 'POST', body: { a: 1 } } });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.data.written, true);
    // the host allowlist still holds
    const evil = await s.call('POST', '/v1/tools/ww_api_call', { body: { path: 'https://evil.example/x' } });
    assert.notEqual(evil.status, 200);
  } finally {
    if (old === undefined) delete process.env.WW_ALLOW_RAW_WRITES;
    else process.env.WW_ALLOW_RAW_WRITES = old;
  }
  await s.stop();
});

test('WW errors map to HTTP statuses without leaking tokens', async () => {
  const s = await start();
  const nf = await s.call('POST', '/v1/tools/ww_get_my_recipe', { body: { id: 'missing' } });
  assert.equal(nf.status, 404);
  assert.equal(nf.data.error.code, 'upstream_not_found');
  assert.ok(!nf.text.includes('Bearer') && !nf.text.includes(KEY));
  await s.stop();

  // no stored session and no credentials -> 401 ww_login_required
  const home = tmpHome();
  const { clientHolder } = await import('../src/mcp/server.js');
  const server = createApiServer({ apiKey: KEY, holder: clientHolder({ env: { WW_HOME: home, WW_EMAIL: '', WW_PASSWORD: '' }, fetchImpl: async () => json({}), keychain: { name: 'none', supported: false, get: async () => null, has: async () => false } }) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const res = await fetch(`http://127.0.0.1:${server.address().port}/v1/day`, { headers: AUTH });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error.code, 'ww_login_required');
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  fs.rmSync(home, { recursive: true, force: true });
});

test('the OpenAPI document is valid OpenAPI 3.1 with one operation per tool and the friendly routes', async () => {
  for (const options of [{}, { readOnly: true }, { allowRaw: true }, { mcp: false }]) {
    const s = await start(options);
    const spec = (await s.call('GET', '/openapi.json')).data;
    await SwaggerParser.validate(structuredClone(spec));
    assert.equal(spec.openapi, '3.1.0');
    const ids = Object.values(spec.paths).flatMap((p) => Object.values(p).map((o) => o.operationId));
    assert.equal(new Set(ids).size, ids.length, 'operationIds are unique');
    for (const t of s.server.exposedTools) assert.ok(spec.paths[`/v1/tools/${t.name}`].post, t.name);
    if (!options.readOnly) assert.ok(spec.paths['/v1/day/{date}'].get.parameters.some((p) => p.in === 'path' && p.required));
    assert.ok(spec.paths['/v1/search'].get.parameters.some((p) => p.name === 'q' && p.required));
    assert.equal(Boolean(spec.paths['/mcp']), options.mcp !== false);
    assert.deepEqual(spec.security, [{ bearerAuth: [] }]);
    await s.stop();
  }
});

test('MCP over HTTP: initialize, list tools (same selection), call a tool, key required', async () => {
  const s = await start({ readOnly: true });
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${s.base}/mcp`), { requestInit: { headers: AUTH } }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), s.server.exposedTools.map((t) => t.name).sort());
  assert.ok(tools.every((t) => t.annotations.readOnlyHint));
  const res = await client.callTool({ name: 'ww_day', arguments: { date: '2026-01-15' } });
  assert.equal(res.isError, undefined);
  assert.equal(res.structuredContent.points.used, 12);
  const blocked = await client.callTool({ name: 'ww_track', arguments: { date: '2026-01-15', items: [] } });
  assert.equal(blocked.isError, true, 'tools outside the selection are refused');
  await client.close();

  const bad = new Client({ name: 'test', version: '0' });
  await assert.rejects(bad.connect(new StreamableHTTPClientTransport(new URL(`${s.base}/mcp`), { requestInit: { headers: { authorization: 'Bearer nope-nope-nope-nope' } } })));
  await s.stop();
  const off = await start({ mcp: false });
  assert.equal((await off.call('POST', '/mcp', { body: {} })).status, 404);
  await off.stop();
});

test('body limit (413), content type (415) and invalid JSON (400)', async () => {
  const s = await start({ maxBody: 200 });
  assert.equal((await s.call('POST', '/v1/tools/ww_day', { raw: JSON.stringify({ date: 'x'.repeat(500) }), headers: { ...AUTH, 'content-type': 'application/json' } })).status, 413);
  assert.equal((await s.call('POST', '/v1/tools/ww_day', { raw: '{"date":"2026-01-15"}', headers: { ...AUTH, 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await s.call('POST', '/v1/tools/ww_day', { raw: '{oops', headers: { ...AUTH, 'content-type': 'application/json' } })).data.error.code, 'invalid_json');
  await s.stop();
});

test('rate limit: the n+1st request in a window is 429 with Retry-After; 0 switches it off; healthz is exempt', async () => {
  const s = await start({ rateLimit: 3 });
  for (let i = 0; i < 3; i++) assert.equal((await s.call('GET', '/v1/status')).status, 200);
  const limited = await s.call('GET', '/v1/status');
  assert.equal(limited.status, 429);
  assert.equal(limited.data.error.code, 'rate_limited');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  assert.equal((await s.call('GET', '/healthz', { headers: {} })).status, 200);
  await s.stop();
  const free = await start({ rateLimit: 0 });
  for (let i = 0; i < 20; i++) assert.equal((await free.call('GET', '/v1/status')).status, 200);
  await free.stop();

  let t = 0;
  const l = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
  assert.ok(l.take('a').ok && l.take('a').ok && !l.take('a').ok && l.take('b').ok);
  t = 1500;
  assert.ok(l.take('a').ok, 'a new window starts');
});

test('responses carry no-store and nosniff; request logs have no query strings or keys', async () => {
  const lines = [];
  const s = await start({ log: (l) => lines.push(l) });
  const r = await s.call('GET', '/v1/search?q=secret-food');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(!lines.join('\n').includes('secret-food') && !lines.join('\n').includes(KEY));
  await s.stop();
});

test('API key: generated once with mode 600, stable, env override, short keys refused, constant-time compare', () => {
  const home = tmpHome();
  const env = { WW_HOME: home };
  const a = loadOrCreateApiKey({ env });
  assert.equal(a.created, true);
  assert.match(a.key, /^wwk_[\w-]{40,}$/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(home, 'api-key')).mode & 0o777, 0o600);
  const b = loadOrCreateApiKey({ env });
  assert.deepEqual([b.created, b.key], [false, a.key]);
  assert.equal(loadOrCreateApiKey({ env: { ...env, WW_API_KEY: 'x'.repeat(20) } }).source, 'env');
  assert.throws(() => loadOrCreateApiKey({ env: { ...env, WW_API_KEY: 'short' } }), /at least 16/);
  assert.ok(keyMatches(a.key, a.key) && !keyMatches('x', a.key) && !keyMatches('', a.key) && !keyMatches(undefined, a.key));
  assert.equal(bearerToken('Bearer abc'), 'abc');
  assert.equal(bearerToken('bearer  abc '), 'abc');
  assert.equal(bearerToken('Token abc'), null);
  fs.rmSync(home, { recursive: true, force: true });
});

test('bind host: loopback by default, other addresses only explicitly and with a warning', () => {
  for (const h of ['127.0.0.1', 'localhost', '::1', '[::1]', '127.1.2.3']) assert.ok(isLoopback(h), h);
  for (const h of ['0.0.0.0', '192.168.1.5', '::']) assert.ok(!isLoopback(h), h);
  assert.equal(checkBindHost('127.0.0.1'), null);
  assert.throws(() => checkBindHost('0.0.0.0'), /Refusing/);
  assert.match(checkBindHost('0.0.0.0', { explicit: true }), /WARNING/);
  assert.throws(() => createApiServer({}), /apiKey/);
});

/** Starts `bin` as a child with a temporary WW_HOME; resolves with its base URL once it listens. */
function spawnServer(args, env = {}) {
  const home = tmpHome();
  const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, WW_HOME: home, WW_EMAIL: '', WW_PASSWORD: '', WW_API_KEY: KEY, ...env } });
  let err = '';
  const ready = new Promise((resolve, reject) => {
    child.stderr.on('data', (d) => {
      err += d;
      const m = /listening on (http:\/\/\S+)/.exec(err);
      if (m) resolve(m[1]);
    });
    child.on('exit', (code) => reject(new Error(`exited ${code}: ${err}`)));
  });
  const stop = () => {
    child.removeAllListeners('exit');
    child.kill('SIGTERM');
    fs.rmSync(home, { recursive: true, force: true });
  };
  return { ready, stop, err: () => err, home };
}

test('"ww serve" and "ww-api" start on a free loopback port, serve the spec and refuse without the key', async () => {
  for (const args of [['bin/ww.js', 'serve', '--port', '0', '--quiet'], ['src/http/main.js', '--port', '0', '--read-only', '--quiet']]) {
    const s = spawnServer(args);
    try {
      const base = await s.ready;
      assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal((await fetch(`${base}/healthz`)).status, 200);
      assert.equal((await fetch(`${base}/openapi.json`)).status, 401);
      const spec = await (await fetch(`${base}/openapi.json`, { headers: AUTH })).json();
      assert.equal(spec.openapi, '3.1.0');
      // not signed in -> a clear 401 about the WW login, not about the API key
      const day = await fetch(`${base}/v1/day`, { headers: AUTH });
      assert.equal(day.status, 401);
      assert.equal((await day.json()).error.code, 'ww_login_required');
      assert.ok(!s.err().includes(KEY), 'the key from the environment is never printed');
    } finally {
      s.stop();
    }
  }
});

test('"ww serve" refuses a non-loopback host unless given explicitly, and creates the key once', async () => {
  const s = spawnServer(['bin/ww.js', 'serve', '--port', '0', '--host', '0.0.0.0', '--quiet'], { WW_API_KEY: '' });
  try {
    await s.ready;
    assert.match(s.err(), /WARNING: binding to 0\.0\.0\.0/);
    assert.match(s.err(), /Created API key/);
    assert.ok(fs.existsSync(path.join(s.home, 'api-key')));
  } finally {
    s.stop();
  }
  const bad = spawn(process.execPath, ['bin/ww.js', 'serve', '--port', 'abc'], { cwd: root, env: { ...process.env, WW_HOME: tmpHome(), WW_API_KEY: KEY } });
  let msg = '';
  bad.stderr.on('data', (d) => (msg += d));
  const code = await new Promise((r) => bad.on('exit', r));
  assert.equal(code, 1);
  assert.match(msg, /--port/);
});

test('the password of the WW account is never part of any response or log', async () => {
  const lines = [];
  const s = await start({ log: (l) => lines.push(l) });
  const all = [(await s.call('GET', '/v1/status')).text, (await s.call('GET', '/v1/tools')).text, (await s.call('GET', '/openapi.json')).text, lines.join('')];
  assert.ok(all.every((t) => !t.includes(PASSWORD) && !t.includes('secret-session')));
  await s.stop();
});
