import test from 'node:test';
import assert from 'node:assert/strict';
import { WwError } from '../src/core/client.js';
import { EMAIL, authorizeRedirect, fakeJwt, json, scriptedFetch, setup, writeAuth } from './helpers.js';

const isApi = (u) => u.host.startsWith('cmx.') || u.host === 'api.ww.com';

function signedIn(handlers, opts = {}) {
  const t = setup({ handlers, ...opts });
  writeAuth(t.home, { region: opts.region ?? 'de', email: EMAIL, tokenId: 'tok', jwt: fakeJwt(), memberId: 'member-0001' });
  return t;
}

test('call sends the bearer token and browser headers to the cmx host of the region', async () => {
  const t = signedIn([[isApi, () => json({ ok: true })]], { env: { WW_REGION: 'co.uk' } });
  assert.deepEqual(await t.ww.call('/api/v1/cmx/profile-options', { query: { a: 1, b: undefined } }), { ok: true });
  const c = t.fetchImpl.calls[0];
  assert.equal(c.url.href, 'https://cmx.weightwatchers.co.uk/api/v1/cmx/profile-options?a=1');
  assert.match(c.headers.authorization, /^Bearer .+\..+\..+$/);
  assert.equal(c.headers.accept, 'application/json');
  assert.ok(c.headers['x-client-timestamp']);
  assert.equal(c.headers['content-type'], undefined);
  assert.equal(c.redirect, 'error', 'the bearer token is never forwarded to a redirect target');
  t.cleanup();
});

test('401 renews the token once and repeats the call', async () => {
  let n = 0;
  const fresh = fakeJwt({ sub: 'member-0001' });
  const t = signedIn([
    [(u) => u.pathname === '/openam/oauth2/authorize', () => authorizeRedirect(fresh)],
    [isApi, (u, init) => (n++ === 0 ? new Response('expired', { status: 401 }) : json({ auth: init.headers.authorization }))],
  ]);
  const res = await t.ww.call('api/v1/x');
  assert.equal(res.auth, `Bearer ${fresh}`);
  assert.equal(t.fetchImpl.calls.filter((c) => isApi(c.url)).length, 2);
  t.cleanup();
});

test('a second 401 is an error, not a loop', async () => {
  const t = signedIn([
    [(u) => u.pathname === '/openam/oauth2/authorize', () => authorizeRedirect(fakeJwt())],
    [isApi, () => new Response('nope', { status: 401 })],
  ]);
  await assert.rejects(t.ww.call('api/v1/x'), (e) => e instanceof WwError && e.status === 401);
  assert.equal(t.fetchImpl.calls.filter((c) => isApi(c.url)).length, 2);
  t.cleanup();
});

test('non-2xx responses become WwError with status and path', async () => {
  const t = signedIn([[isApi, () => new Response('gone', { status: 404 })]]);
  await assert.rejects(t.ww.call('api/v3/public/foods/x'), (e) => e.status === 404 && e.message.includes('/api/v3/public/foods/x') && e.message.includes('gone'));
  t.cleanup();
});

test('empty and non-JSON bodies', async () => {
  const t = signedIn([
    [(u) => u.pathname.endsWith('/empty'), () => new Response(null, { status: 204 })],
    [isApi, () => new Response('plain text', { status: 200 })],
  ]);
  assert.equal(await t.ww.call('api/empty'), null);
  assert.equal(await t.ww.call('api/text'), 'plain text');
  t.cleanup();
});

test('only the cmx host and api.ww.com are ever called (the token cannot be sent elsewhere)', async () => {
  const t = signedIn([[isApi, () => json({})]]);
  for (const bad of ['https://evil.example/steal', 'http://cmx.weightwatchers.de/x', 'https://cmx.weightwatchers.de.evil.example/x', 'https://user:pw@cmx.weightwatchers.de/x', 'https://auth.weightwatchers.de/login-apis/v1/authenticate']) {
    await assert.rejects(t.ww.call(bad), /Refusing/, bad);
  }
  // Protocol-relative and traversal-looking paths stay on the cmx host.
  await t.ww.call('//evil.example/x').then(
    () => assert.equal(t.fetchImpl.calls.at(-1).url.host, 'cmx.weightwatchers.de'),
    (e) => assert.match(e.message, /Refusing/)
  );
  await t.ww.call('https://api.ww.com/v1/health-tracking/providers/summary');
  assert.equal(t.fetchImpl.calls.at(-1).url.host, 'api.ww.com');
  assert.ok(t.fetchImpl.calls.every((c) => c.url.host === 'cmx.weightwatchers.de' || c.url.host === 'api.ww.com'));
  t.cleanup();
});

const DAY = {
  today: {
    trackedFoods: {
      morning: [{ entryId: 'e1', _id: 'f1', versionId: 'v1', name: 'Example oats', points: 4, portionId: 'p1', portionSize: 50, portionName: 'g', sourceType: 'WWFOOD' }],
      evening: [{ entryId: 'e2', _id: 'f2', _displayName: 'Example soup', points: 2.5, sourceType: 'MEMBERRECIPE' }],
      midday: [],
    },
  },
};

test('tracked groups entries by slot and sums the points', async () => {
  const t = signedIn([[(u) => u.pathname === '/api/v3/cmx/operations/composed/members/~/my-day/2026-01-15', () => json(DAY)]]);
  const r = await t.ww.tracked('2026-01-15');
  assert.equal(r.totalPoints, 6.5);
  assert.deepEqual(Object.keys(r.meals), ['morning', 'midday', 'evening', 'anytime']);
  assert.equal(r.meals.morning[0].entryId, 'e1');
  assert.equal(r.meals.evening[0].name, 'Example soup');
  assert.deepEqual(r.meals.anytime, []);
  t.cleanup();
});

test('daySummary, track, untrack, search, calculatePoints use the expected endpoints', async () => {
  const t = signedIn([[isApi, (u, init) => json({ points: 7, pointsPrecise: 6.8, method: init.method })]]);
  await t.ww.daySummary('2026-01-15');
  assert.equal(t.fetchImpl.calls.at(-1).url.pathname, '/api/v4/cmx/operations/composed/members/~/my-day-summary/2026-01-15');

  await t.ww.track('2026-01-15', [{ name: 'Quick', points: 2, timeOfDay: 'anytime', isQuickAdd: true }]);
  let c = t.fetchImpl.calls.at(-1);
  assert.equal(c.method, 'POST');
  assert.equal(c.url.pathname, '/api/v3/cmx/members/~/trackedFoods/2026-01-15');
  assert.equal(c.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(c.body), [{ name: 'Quick', points: 2, timeOfDay: 'anytime', isQuickAdd: true }]);

  assert.deepEqual(await t.ww.untrack('2026-01-15', ['e1']), { untracked: 1, date: '2026-01-15' });
  c = t.fetchImpl.calls.at(-1);
  assert.equal(c.method, 'DELETE');
  assert.deepEqual(JSON.parse(c.body), [{ entryId: 'e1', isQuickAdd: false }]);

  await t.ww.search('oats', { limit: 5 });
  c = t.fetchImpl.calls.at(-1);
  assert.equal(c.url.pathname, '/api/v3/search/foods');
  assert.equal(c.url.searchParams.get('query'), 'oats');
  assert.equal(c.url.searchParams.get('size'), '5');

  const pts = await t.ww.calculatePoints({ nutrition: { calories: 100 } });
  c = t.fetchImpl.calls.at(-1);
  assert.equal(c.method, 'POST');
  assert.equal(c.url.searchParams.get('program'), 'maxpointsSimple');
  assert.deepEqual(JSON.parse(c.body), {
    name: 'Calculation',
    nutrition: { calories: 100, fat: 0, saturatedFat: 0, sugar: 0, carbs: 0, protein: 0 },
  });
  assert.equal(pts.points, 7);
  assert.deepEqual(pts.assumedZero, ['fat', 'saturatedFat', 'sugar', 'carbs', 'protein']);

  // totalFat is an alias of fat; fields that were given are not touched
  const aliased = await t.ww.calculatePoints({ nutrition: { calories: 100, totalFat: 3, saturatedFat: 1, sugar: 2, carbs: 10, protein: 5, fiber: 1 } });
  assert.deepEqual(JSON.parse(t.fetchImpl.calls.at(-1).body).nutrition, { calories: 100, fat: 3, saturatedFat: 1, sugar: 2, carbs: 10, protein: 5, fiber: 1 });
  assert.deepEqual(aliased.assumedZero, []);
  await assert.rejects(t.ww.calculatePoints({}), /nutrition is required/);
  t.cleanup();
});

test('foodDetail picks the endpoint by source type and escapes the ID', async () => {
  const t = signedIn([[isApi, () => json({})]]);
  await t.ww.foodDetail({ sourceType: 'MEMBERFOOD', id: 'a/b' });
  assert.equal(t.fetchImpl.calls.at(-1).url.pathname, '/api/v3/cmx/members/~/custom-foods/foods/a%2Fb');
  await assert.rejects(t.ww.foodDetail({ sourceType: 'NOPE', id: 'x' }), /Unknown sourceType/);
  t.cleanup();
});

test('memberId comes from the stored sign-in', async () => {
  const t = signedIn([]);
  assert.equal(await t.ww.memberId(), 'member-0001');
  t.cleanup();
});

test('scriptedFetch helper rejects unexpected requests (guards the tests themselves)', async () => {
  await assert.rejects(scriptedFetch([])('https://example.test/'), /unexpected request/);
});
