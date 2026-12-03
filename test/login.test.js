import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startLocalLogin, MAX_ATTEMPTS } from '../src/login/local.js';
import { EMAIL, PASSWORD } from './helpers.js';

function fakeAuth({ fail = false } = {}) {
  const calls = [];
  return {
    calls,
    region: () => 'de',
    keychain: { name: 'fake keychain' },
    async login(email, password, opts) {
      calls.push({ email, password, opts });
      if (fail) throw new Error('Sign-in failed (HTTP 401). Check e-mail, password and region (de).');
      return { memberId: 'member-0001', expiresAt: new Date(), passwordSaved: Boolean(opts.savePassword) };
    },
  };
}

const form = (fields) => new URLSearchParams(fields).toString();
const post = (base, body, headers = {}) =>
  fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body });

function rawGet(port, host, path = '/') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, headers: { host } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

const secretOf = (url) => new URL(url).searchParams.get('k');

test('binds to loopback only and serves the form only with the key', async () => {
  const login = await startLocalLogin({ auth: fakeAuth() });
  try {
    const u = new URL(login.url);
    assert.equal(u.hostname, '127.0.0.1');
    assert.ok(secretOf(login.url).length >= 24, 'random key');
    const base = u.origin;
    assert.equal((await fetch(`${base}/`)).status, 403);
    assert.equal((await fetch(`${base}/?k=wrong`)).status, 403);
    const ok = await fetch(login.url);
    assert.equal(ok.status, 200);
    const html = await ok.text();
    assert.match(html, /name="password" type="password"/);
    assert.match(html, /name="savePassword"/);
    assert.ok(!/<script/i.test(html), 'no scripts');
    assert.match(ok.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(`${base}/other?k=${secretOf(login.url)}`)).status, 404);
  } finally {
    login.close();
  }
});

test('requests with a foreign Host header are refused (DNS rebinding)', async () => {
  const login = await startLocalLogin({ auth: fakeAuth() });
  try {
    const port = login.port;
    assert.equal(await rawGet(port, `evil.example:${port}`, `/?k=${secretOf(login.url)}`), 421);
    assert.equal(await rawGet(port, `localhost:${port}`, `/?k=${secretOf(login.url)}`), 200);
    assert.equal(await rawGet(port, '127.0.0.1:1', `/?k=${secretOf(login.url)}`), 421);
  } finally {
    login.close();
  }
});

test('POST needs the key, rejects foreign origins and oversized bodies', async () => {
  const auth = fakeAuth();
  const login = await startLocalLogin({ auth });
  const base = new URL(login.url).origin;
  const k = secretOf(login.url);
  try {
    assert.equal((await post(base, form({ email: EMAIL, password: PASSWORD }))).status, 403);
    assert.equal((await post(base, form({ k: 'nope', email: EMAIL, password: PASSWORD }))).status, 403);
    assert.equal((await post(base, form({ k, email: EMAIL, password: PASSWORD }), { origin: 'http://evil.example' })).status, 403);
    assert.equal((await post(base, form({ k, email: EMAIL, password: 'x'.repeat(20000) }))).status, 413);
    assert.equal(auth.calls.length, 0, 'nothing reached the sign-in without the key');
  } finally {
    login.close();
  }
});

test('successful sign-in resolves, the password is stored only with the checkbox', async () => {
  for (const [checked, expected] of [[false, false], [true, true]]) {
    const auth = fakeAuth();
    const login = await startLocalLogin({ auth, closeDelayMs: 10 });
    const base = new URL(login.url).origin;
    const res = await post(base, form({ k: secretOf(login.url), email: EMAIL, password: PASSWORD, ...(checked ? { savePassword: '1' } : {}) }), { origin: base });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(!html.includes(PASSWORD));
    const r = await login.result;
    assert.equal(r.email, EMAIL);
    assert.equal(r.passwordSaved, expected);
    assert.deepEqual(auth.calls, [{ email: EMAIL, password: PASSWORD, opts: { region: 'de', savePassword: expected } }]);
    assert.ok(!JSON.stringify(r).includes(PASSWORD));
    login.close();
  }
});

test('failed sign-in shows the error, keeps the form, never echoes the password; attempts are limited', async () => {
  const auth = fakeAuth({ fail: true });
  const login = await startLocalLogin({ auth });
  const base = new URL(login.url).origin;
  const k = secretOf(login.url);
  try {
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      const res = await post(base, form({ k, email: EMAIL, password: PASSWORD }));
      assert.equal(res.status, 401);
      const html = await res.text();
      assert.match(html, /Sign-in failed/);
      assert.ok(!html.includes(PASSWORD));
      assert.ok(html.includes(EMAIL), 'e-mail is kept for the retry');
    }
    const last = await post(base, form({ k, email: EMAIL, password: PASSWORD }));
    assert.equal(last.status, 429);
    await assert.rejects(login.result, /Too many failed/);
  } finally {
    login.close();
  }
});

test('missing fields, cancel and timeout', async () => {
  let login = await startLocalLogin({ auth: fakeAuth() });
  const base = new URL(login.url).origin;
  const res = await post(base, form({ k: secretOf(login.url), email: EMAIL, password: '' }));
  assert.equal(res.status, 400);
  login.close();
  await assert.rejects(login.result, /cancelled/);

  login = await startLocalLogin({ auth: fakeAuth(), timeoutMs: 20 });
  await assert.rejects(login.result, /No sign-in within/);
});
