import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AuthError, inspectJwt } from '../src/core/auth.js';
import { normalizeRegion, REGIONS } from '../src/core/config.js';
import { EMAIL, PASSWORD, authorizeRedirect, fakeJwt, fakeKeychain, isAuthenticate, isAuthorize, json, readAuth, setup, writeAuth } from './helpers.js';

test('login stores the session with mode 600 and never the password', async () => {
  const jwt = fakeJwt({ sub: 'member-42' });
  const t = setup({ handlers: [[isAuthenticate, () => json({ data: { tokenId: 'tok-1' } })], [isAuthorize, () => authorizeRedirect(jwt)]] });
  const res = await t.auth.login(EMAIL, PASSWORD);
  assert.equal(res.memberId, 'member-42');
  assert.equal(res.passwordSaved, false);
  const raw = fs.readFileSync(t.file, 'utf8');
  assert.ok(!raw.includes(PASSWORD), 'password must not be written to auth.json');
  assert.ok(!('password' in JSON.parse(raw)));
  assert.equal(JSON.parse(raw).tokenId, 'tok-1');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(t.file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(t.home).mode & 0o777, 0o700);
  }
  assert.equal(t.keychain.log.length, 0, 'keychain untouched without savePassword');
  // The credentials went to the auth host of the default region only.
  assert.equal(t.fetchImpl.calls[0].url.host, 'auth.weightwatchers.de');
  assert.equal(JSON.parse(t.fetchImpl.calls[0].body).password, PASSWORD);
  // Credentials are never replayed to a redirect target; the authorize step is read by hand (302 expected).
  assert.equal(t.fetchImpl.calls[0].redirect, 'error');
  assert.equal(t.fetchImpl.calls[1].redirect, 'manual');
  t.cleanup();
});

test('an existing config directory with loose permissions is tightened to 700', async () => {
  if (process.platform === 'win32') return;
  const t = setup({ handlers: [[isAuthenticate, () => json({ data: { tokenId: 't' } })], [isAuthorize, () => authorizeRedirect(fakeJwt())]] });
  fs.chmodSync(t.home, 0o755);
  await t.auth.login(EMAIL, PASSWORD);
  assert.equal(fs.statSync(t.home).mode & 0o777, 0o700);
  t.cleanup();
});

test('login with savePassword stores the password in the keychain, not in the file', async () => {
  const t = setup({ handlers: [[isAuthenticate, () => json({ data: { tokenId: 't' } })], [isAuthorize, () => authorizeRedirect(fakeJwt())]] });
  const res = await t.auth.login(EMAIL, PASSWORD, { savePassword: true });
  assert.equal(res.passwordSaved, true);
  assert.equal(t.keychain.store.get(EMAIL), PASSWORD);
  assert.ok(!fs.readFileSync(t.file, 'utf8').includes(PASSWORD));
  t.cleanup();
});

test('login with savePassword fails loudly when no keychain is available', async () => {
  const t = setup({
    keychain: fakeKeychain({ available: false }),
    handlers: [[isAuthenticate, () => json({ data: { tokenId: 't' } })], [isAuthorize, () => authorizeRedirect(fakeJwt())]],
  });
  await assert.rejects(t.auth.login(EMAIL, PASSWORD, { savePassword: true }), /unavailable/);
  t.cleanup();
});

test('failed sign-in reports the status without echoing credentials', async () => {
  const t = setup({ handlers: [[isAuthenticate, () => json({ message: 'Invalid credentials' }, 401)]] });
  await assert.rejects(t.auth.login(EMAIL, PASSWORD), (err) => {
    assert.ok(err instanceof AuthError);
    assert.match(err.message, /HTTP 401/);
    assert.ok(!err.message.includes(PASSWORD));
    return true;
  });
  assert.equal(fs.existsSync(t.file), false);
  t.cleanup();
});

test('token returns the stored JWT while it is valid, without any request', async () => {
  const t = setup();
  const jwt = fakeJwt({ expiresInSec: 3600 });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'tok', jwt });
  assert.equal(await t.auth.token(), jwt);
  assert.equal(t.fetchImpl.calls.length, 0);
  t.cleanup();
});

test('an expiring JWT is renewed from the stored session and saved', async () => {
  const fresh = fakeJwt({ expiresInSec: 3600 });
  const t = setup({ handlers: [[isAuthorize, (u, init) => (init.headers.cookie === 'wwAuth2=tok' ? authorizeRedirect(fresh) : new Response(null, { status: 401 }))]] });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'tok', jwt: fakeJwt({ expiresInSec: 30 }), memberId: 'member-1' });
  assert.equal(await t.auth.token(), fresh);
  assert.equal(readAuth(t.home).jwt, fresh);
  assert.equal(readAuth(t.home).memberId, 'member-0001', 'member comes from the fresh JWT');
  t.cleanup();
});

test('force renews even a valid JWT', async () => {
  const fresh = fakeJwt();
  const t = setup({ handlers: [[isAuthorize, () => authorizeRedirect(fresh)]] });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'tok', jwt: fakeJwt() });
  assert.equal(await t.auth.token({ force: true }), fresh);
  t.cleanup();
});

test('concurrent token() calls share one renewal', async () => {
  const t = setup({ handlers: [[isAuthorize, () => authorizeRedirect(fakeJwt())]] });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'tok', jwt: fakeJwt({ expiresInSec: -10 }) });
  await Promise.all([t.auth.token(), t.auth.token(), t.auth.token()]);
  assert.equal(t.fetchImpl.calls.length, 1);
  t.cleanup();
});

test('expired session + WW_PASSWORD: signs in again unattended', async () => {
  const fresh = fakeJwt({ sub: 'member-9' });
  let authorizeCalls = 0;
  const t = setup({
    env: { WW_PASSWORD: PASSWORD },
    handlers: [
      [isAuthenticate, () => json({ data: { tokenId: 'tok-new' } })],
      [isAuthorize, (u, init) => (init.headers.cookie === 'wwAuth2=tok-old' ? (authorizeCalls++, new Response(null, { status: 200 })) : authorizeRedirect(fresh))],
    ],
  });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'tok-old', jwt: fakeJwt({ expiresInSec: -10 }) });
  assert.equal(await t.auth.token(), fresh);
  assert.equal(authorizeCalls, 1);
  assert.equal(readAuth(t.home).tokenId, 'tok-new');
  assert.equal(t.keychain.log.length, 0, 'env password wins, keychain is not consulted');
  assert.ok(!fs.readFileSync(t.file, 'utf8').includes(PASSWORD));
  t.cleanup();
});

test('WW_EMAIL + WW_PASSWORD sign in without any stored session (server use)', async () => {
  const t = setup({ env: { WW_EMAIL: EMAIL, WW_PASSWORD: PASSWORD }, handlers: [[isAuthenticate, () => json({ data: { tokenId: 't' } })], [isAuthorize, () => authorizeRedirect(fakeJwt())]] });
  assert.ok(await t.auth.token());
  assert.equal(JSON.parse(t.fetchImpl.calls[0].body).username, EMAIL);
  t.cleanup();
});

test('expired session without env: the keychain password is used', async () => {
  const keychain = fakeKeychain();
  keychain.store.set(EMAIL, PASSWORD);
  const fresh = fakeJwt();
  const t = setup({
    keychain,
    handlers: [
      [isAuthenticate, (u, init) => (JSON.parse(init.body).password === PASSWORD ? json({ data: { tokenId: 'n' } }) : json({}, 401))],
      [isAuthorize, (u, init) => (init.headers.cookie === 'wwAuth2=old' ? new Response(null, { status: 200 }) : authorizeRedirect(fresh))],
    ],
  });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'old', jwt: fakeJwt({ expiresInSec: -1 }) });
  assert.equal(await t.auth.token(), fresh);
  assert.deepEqual(keychain.log.filter((l) => l[0] === 'get'), [['get', EMAIL]]);
  t.cleanup();
});

test('expired session and no password anywhere: an actionable AuthError', async () => {
  const t = setup({ handlers: [[isAuthorize, () => new Response(null, { status: 200 })]] });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'old', jwt: fakeJwt({ expiresInSec: -1 }) });
  await assert.rejects(t.auth.token(), (err) => err instanceof AuthError && /ww login/.test(err.message) && /WW_PASSWORD/.test(err.message));
  t.cleanup();
});

test('not signed in at all', async () => {
  const t = setup();
  await assert.rejects(t.auth.token(), /Not signed in/);
  t.cleanup();
});

test('legacy auth.json with a plaintext password: warns, never rewrites it, migrates to the keychain on use', async () => {
  const fresh = fakeJwt();
  const t = setup({ handlers: [[isAuthorize, () => authorizeRedirect(fresh)]] });
  writeAuth(t.home, { tld: 'de', email: EMAIL, tokenId: 'tok', jwt: fakeJwt({ expiresInSec: -5 }), password: PASSWORD });
  const before = fs.readFileSync(t.file, 'utf8');
  const loaded = t.auth.load();
  assert.ok(!('password' in loaded), 'password is not part of the loaded data');
  assert.equal(fs.readFileSync(t.file, 'utf8'), before, 'reading must not modify the file');
  assert.equal(t.warnings.length, 1);
  assert.ok(!t.warnings[0].includes(PASSWORD));

  await t.auth.token(); // renews and saves
  assert.equal(t.keychain.store.get(EMAIL), PASSWORD, 'migrated into the keychain');
  assert.ok(!fs.readFileSync(t.file, 'utf8').includes(PASSWORD), 'the next write drops the field');
  assert.equal(readAuth(t.home).tld, 'de', 'legacy tld key is kept and understood');
  t.cleanup();
});

test('legacy password stays usable for this process when the keychain is unavailable', async () => {
  const fresh = fakeJwt();
  const t = setup({
    keychain: fakeKeychain({ available: false }),
    handlers: [
      [isAuthenticate, (u, init) => (JSON.parse(init.body).password === PASSWORD ? json({ data: { tokenId: 'n' } }) : json({}, 401))],
      [isAuthorize, (u, init) => (init.headers.cookie === 'wwAuth2=old' ? new Response(null, { status: 200 }) : authorizeRedirect(fresh))],
    ],
  });
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'old', jwt: fakeJwt({ expiresInSec: -5 }), password: PASSWORD });
  assert.equal(await t.auth.token(), fresh);
  assert.ok(!fs.readFileSync(t.file, 'utf8').includes(PASSWORD));
  t.cleanup();
});

test('save() never writes a password field', () => {
  const t = setup();
  t.auth.save({ email: EMAIL, password: PASSWORD, tokenId: 'x' });
  assert.ok(!fs.readFileSync(t.file, 'utf8').includes(PASSWORD));
  t.cleanup();
});

test('region: option > WW_REGION > stored > de, and it is validated', () => {
  let t = setup();
  assert.equal(t.auth.region(), 'de');
  writeAuth(t.home, { region: 'com' });
  assert.equal(t.auth.region(), 'com');
  t.cleanup();
  t = setup({ env: { WW_REGION: 'co.uk' } });
  writeAuth(t.home, { region: 'com' });
  assert.equal(t.auth.region(), 'co.uk');
  t.cleanup();
  t = setup({ env: { WW_REGION: 'co.uk' }, region: 'fr' });
  assert.equal(t.auth.region(), 'fr');
  t.cleanup();
  for (const bad of ['evil.com/x', 'de@evil.test', '../de', '', 'DE.', 'a', 'co.de', 'com.de', 'xyz', 'co.uk.evil', 'at', 'se']) assert.throws(() => normalizeRegion(bad), /Invalid region/);
  assert.equal(normalizeRegion(' DE '), 'de');
  for (const ok of REGIONS) assert.equal(normalizeRegion(ok), ok);
});

test('region is used for the auth hosts', async () => {
  const t = setup({ env: { WW_REGION: 'co.uk' }, handlers: [[isAuthenticate, () => json({ data: { tokenId: 't' } })], [isAuthorize, () => authorizeRedirect(fakeJwt())]] });
  await t.auth.login(EMAIL, PASSWORD);
  assert.deepEqual([...new Set(t.fetchImpl.calls.map((c) => c.url.host))], ['auth.weightwatchers.co.uk']);
  assert.equal(readAuth(t.home).region, 'co.uk');
  t.cleanup();
});

test('status exposes state but never token or password', async () => {
  const keychain = fakeKeychain();
  keychain.store.set(EMAIL, PASSWORD);
  const t = setup({ keychain });
  assert.equal((await t.auth.status()).loggedIn, false);
  const jwt = fakeJwt();
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'secret-session', jwt, memberId: 'member-1' });
  const s = await t.auth.status();
  assert.equal(s.loggedIn, true);
  assert.equal(s.passwordSource, 'keychain');
  assert.equal(s.sessionStored, true);
  const text = JSON.stringify(s);
  for (const secret of [jwt, 'secret-session', PASSWORD]) assert.ok(!text.includes(secret));
  assert.deepEqual(keychain.log.filter((l) => l[0] === 'get'), [], 'status must not read the password');
  t.cleanup();
});

test('logout removes the session and optionally the keychain entry', async () => {
  const t = setup();
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'x' });
  t.keychain.store.set(EMAIL, PASSWORD);
  assert.deepEqual(await t.auth.logout(), { removedSession: true });
  assert.equal(fs.existsSync(t.file), false);
  assert.equal(t.keychain.store.size, 1);
  writeAuth(t.home, { region: 'de', email: EMAIL, tokenId: 'x' });
  await t.auth.logout({ keychain: true });
  assert.equal(t.keychain.store.size, 0);
  t.cleanup();
});

test('inspectJwt reads exp and sub, tolerates garbage', () => {
  const info = inspectJwt(fakeJwt({ sub: 'm-1', expiresInSec: 100 }));
  assert.equal(info.memberId, 'm-1');
  assert.ok(info.expiresAt > new Date());
  assert.deepEqual(inspectJwt('nope'), { jwt: false });
  assert.deepEqual(inspectJwt('a.b.c'), { jwt: false });
});
