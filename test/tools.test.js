import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, toolAccess, toolArea } from '../src/tools/index.js';
import { listTools, callTool, describeError, MAX_TEXT } from '../src/mcp/server.js';
import { toJsonSchema } from '../src/tools/schema.js';
import { PASSWORD, json, signedIn } from './helpers.js';

const EXPECTED = {
  ww_day: 'read-only',
  ww_tracked: 'read-only',
  ww_track: 'write',
  ww_untrack: 'destructive',
  ww_frequent_and_recent: 'read-only',
  ww_search_food: 'read-only',
  ww_calculate_points: 'read-only',
  ww_status: 'read-only',
  ww_login: 'write',
  ww_api_call: 'destructive',
  ww_update_tracked: 'destructive',
  ww_copy_tracked: 'write',
  ww_list_my_recipes: 'read-only',
  ww_get_my_recipe: 'read-only',
  ww_create_my_recipe: 'write',
  ww_update_my_recipe: 'destructive',
  ww_delete_my_recipe: 'destructive',
  ww_calculate_recipe_points: 'read-only',
  ww_search_recipes: 'read-only',
  ww_list_my_foods: 'read-only',
  ww_get_my_food: 'read-only',
  ww_create_my_food: 'write',
  ww_update_my_food: 'destructive',
  ww_delete_my_food: 'destructive',
  ww_list_my_meals: 'read-only',
  ww_create_my_meal: 'write',
  ww_update_my_meal: 'destructive',
  ww_delete_my_meal: 'destructive',
  ww_list_favorite_foods: 'read-only',
  ww_add_favorite_food: 'write',
  ww_remove_favorite_food: 'destructive',
  ww_get_water: 'read-only',
  ww_set_water: 'destructive',
  ww_delete_water: 'destructive',
  ww_search_activity: 'read-only',
  ww_calculate_activity_points: 'read-only',
  ww_activity_week: 'read-only',
  ww_log_activity: 'write',
  ww_update_activity: 'destructive',
  ww_delete_activity: 'destructive',
  ww_weight_entries: 'read-only',
  ww_weight_status: 'read-only',
};

test('tool set, naming and access classes', () => {
  assert.deepEqual(Object.fromEntries(TOOLS.map((t) => [t.name, toolAccess(t)])), EXPECTED);
  // Weight is read only on purpose, and nothing calls an unverified endpoint.
  assert.ok(!TOOLS.some((t) => /weight/.test(t.name) && toolAccess(t) !== 'read-only'));
  assert.ok(!TOOLS.some((t) => /steps|sleep|barcode/.test(t.name)));
  for (const t of TOOLS) {
    assert.match(t.name, /^ww_[a-z_]+$/);
    assert.ok(t.description.length > 30, t.name);
    assert.ok(toolArea(t.name));
    assert.equal(typeof t.annotations.readOnlyHint, 'boolean');
    assert.equal(typeof t.annotations.destructiveHint, 'boolean');
  }
  assert.equal(TOOLS.find((t) => t.name === 'ww_api_call').annotations.idempotentHint, false);
  assert.ok(!TOOLS.some((t) => /match_ingredient/.test(t.name)));
});

test('every tool has a valid example and a strict JSON schema', () => {
  for (const t of TOOLS) {
    t.schema.parse(t.example ?? {});
    assert.throws(() => t.schema.parse({ ...(t.example ?? {}), bogus: 1 }), `${t.name} must reject unknown keys`);
    const js = toJsonSchema(t.schema);
    assert.equal(js.type, 'object');
    assert.equal(js.additionalProperties, false);
  }
  const listed = listTools();
  assert.equal(listed.length, TOOLS.length);
  assert.ok(listed.every((t) => t.annotations && t.inputSchema));
});

const DAY_SUMMARY = {
  date: '2026-01-15',
  pointsDetails: { dailyPointsUsed: 12, dailyPointTarget: 30, dailyPointsRemaining: 18, weeklyPointAllowanceRemaining: 20, calories: 900, proteinGrams: 50, weight: 80, weightUnit: 'kg', weightDate: '2026-01-14' },
};

test('ww_day shapes the summary in English', async () => {
  const t = signedIn([[(u) => u.pathname.includes('my-day-summary'), () => json(DAY_SUMMARY)]]);
  const r = await callTool('ww_day', { date: '2026-01-15' }, t.holder);
  assert.equal(r.isError, undefined);
  assert.equal(r.structuredContent.points.remaining, 18);
  assert.deepEqual(r.structuredContent.weight, { value: 80, unit: 'kg', date: '2026-01-14' });
  t.cleanup();
});

test('ww_search_food slims hits and filters recipes', async () => {
  const hits = [
    { _id: 'f1', versionId: 'v1', sourceType: 'WWFOOD', _displayName: 'Rice, basmati', type: 'Super-generic', portions: [{ _id: 'p1', name: 'g', size: 1, weight: 1, weightType: 'g' }, { _id: 'p2', isActive: false }] },
    { _id: 'r1', sourceType: 'WWRECIPE', name: 'Rice pudding', type: 'Recipe' },
    { _id: 'b1', sourceType: 'WWVENDORFOOD', name: 'Brand rice', brandName: 'Brand', type: 'Branded' },
  ];
  const t = signedIn([[(u) => u.pathname === '/api/v3/search/foods', () => json({ hits })]]);
  let r = await callTool('ww_search_food', { query: 'rice' }, t.holder);
  assert.deepEqual(r.structuredContent.hits.map((h) => h.id), ['f1', 'b1']);
  assert.equal(r.structuredContent.hits[0].portions.length, 1);
  r = await callTool('ww_search_food', { query: 'rice', onlyGeneric: true }, t.holder);
  assert.deepEqual(r.structuredContent.hits.map((h) => h.id), ['f1']);
  t.cleanup();
});

test('ww_track: food reference, quick add, and a clear error for incomplete items', async () => {
  const t = signedIn([
    [(u, init) => init.method === 'POST', () => new Response('', { status: 201 })],
    [(u) => u.pathname.includes('/my-day/'), () => json({ today: { trackedFoods: { anytime: [{ entryId: 'e9', name: 'Quick', points: 2 }] } } })],
  ]);
  const r = await callTool(
    'ww_track',
    {
      date: '2026-01-15',
      items: [
        { name: 'Example oats', timeOfDay: 'morning', id: 'f1', versionId: 'v1', portionId: 'p1', portionSize: 50 },
        { name: 'Quick', timeOfDay: 'anytime', points: 2 },
      ],
    },
    t.holder
  );
  assert.equal(r.isError, undefined);
  const body = JSON.parse(t.fetchImpl.calls.find((c) => c.method === 'POST').body);
  assert.deepEqual(body[0], { _id: 'f1', name: 'Example oats', sourceType: 'WWFOOD', versionId: 'v1', portionId: 'p1', portionSize: 50, timeOfDay: 'morning' });
  assert.deepEqual(body[1], { name: 'Quick', points: 2, timeOfDay: 'anytime', isQuickAdd: true });
  assert.equal(r.structuredContent.meals.anytime[0].entryId, 'e9');

  const bad = await callTool('ww_track', { items: [{ name: 'Nothing', timeOfDay: 'anytime' }] }, t.holder);
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /either id .* or points/);
  t.cleanup();
});

test('ww_untrack sends the entry IDs as a DELETE', async () => {
  const t = signedIn([
    [(u, init) => init.method === 'DELETE', () => new Response('', { status: 200 })],
    [(u) => u.pathname.includes('/my-day/'), () => json({ today: { trackedFoods: {} } })],
  ]);
  const r = await callTool('ww_untrack', { date: '2026-01-15', entryIds: ['e1', 'e2'], isQuickAdd: true }, t.holder);
  assert.equal(r.isError, undefined);
  assert.deepEqual(JSON.parse(t.fetchImpl.calls.find((c) => c.method === 'DELETE').body), [
    { entryId: 'e1', isQuickAdd: true },
    { entryId: 'e2', isQuickAdd: true },
  ]);
  t.cleanup();
});

test('invalid input is rejected with a readable error and no request', async () => {
  const t = signedIn([]);
  for (const [name, args] of [
    ['ww_day', { date: '2026-02-30' }],
    ['ww_day', { date: 'tomorrow' }],
    ['ww_track', { items: [] }],
    ['ww_untrack', { entryIds: ['has space'] }],
    ['ww_search_food', { query: 'x', limit: 500 }],
    ['ww_calculate_points', { nutrition: { notAField: 1 } }],
    ['ww_api_call', { path: 'x', method: 'PATCH' }],
    ['ww_set_water', { servings: -1 }],
    ['ww_log_activity', { activityId: 'a1', minutes: 0 }],
    ['ww_log_activity', { activityId: 'a1', minutes: 5, time: '25pm' }],
    ['ww_update_my_recipe', { id: 'has space' }],
    ['ww_weight_entries', { limit: 0 }],
    ['ww_copy_tracked', { fromDate: '2026-01-01' }],
  ]) {
    const r = await callTool(name, args, t.holder);
    assert.equal(r.isError, true, `${name} ${JSON.stringify(args)}`);
    assert.match(r.content[0].text, /^Error: Invalid arguments/);
  }
  assert.equal(t.fetchImpl.calls.length, 0);
  assert.equal((await callTool('ww_nope', {}, t.holder)).isError, true);
  t.cleanup();
});

test('ww_calculate_points returns the points and sends only known nutrients', async () => {
  const t = signedIn([[(u) => u.pathname.includes('calculate-points'), () => json({ points: 5, pointsPrecise: 4.6 })]]);
  const r = await callTool('ww_calculate_points', { nutrition: { calories: 200, protein: 10 } }, t.holder);
  assert.equal(r.structuredContent.points, 5);
  t.cleanup();
});

test('ww_api_call passes method, body and query through and refuses foreign hosts', async () => {
  const t = signedIn([[(u) => u.host === 'cmx.weightwatchers.de', (u, init) => json({ m: init.method })]]);
  const prev = process.env.WW_ALLOW_RAW_WRITES;
  process.env.WW_ALLOW_RAW_WRITES = '1';
  try {
    const r = await callTool('ww_api_call', { path: 'api/v3/cmx/members/~/x', method: 'PUT', body: { a: 1 }, query: { q: true } }, t.holder);
    assert.equal(r.structuredContent.m, 'PUT');
    assert.equal(t.fetchImpl.calls[0].url.searchParams.get('q'), 'true');
  } finally {
    if (prev === undefined) delete process.env.WW_ALLOW_RAW_WRITES;
    else process.env.WW_ALLOW_RAW_WRITES = prev;
  }
  const bad = await callTool('ww_api_call', { path: 'https://evil.example/x' }, t.holder);
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /Refusing/);
  t.cleanup();
});

test('ww_api_call: GET always works, POST/PUT/DELETE need WW_ALLOW_RAW_WRITES=1', async () => {
  const t = signedIn([[(u) => u.host === 'cmx.weightwatchers.de', (u, init) => json({ m: init.method })]]);
  const prev = process.env.WW_ALLOW_RAW_WRITES;
  try {
    for (const flag of [undefined, '', '0', 'true']) {
      if (flag === undefined) delete process.env.WW_ALLOW_RAW_WRITES;
      else process.env.WW_ALLOW_RAW_WRITES = flag;
      const get = await callTool('ww_api_call', { path: 'api/x' }, t.holder);
      assert.equal(get.structuredContent.m, 'GET');
      for (const method of ['POST', 'PUT', 'DELETE']) {
        const r = await callTool('ww_api_call', { path: 'api/x', method }, t.holder);
        assert.equal(r.isError, true, `${method} with WW_ALLOW_RAW_WRITES=${flag}`);
        assert.match(r.content[0].text, /WW_ALLOW_RAW_WRITES=1/);
      }
    }
    assert.ok(t.fetchImpl.calls.every((c) => c.method === 'GET'), 'no write request was sent');
  } finally {
    if (prev === undefined) delete process.env.WW_ALLOW_RAW_WRITES;
    else process.env.WW_ALLOW_RAW_WRITES = prev;
  }
  assert.match(TOOLS.find((x) => x.name === 'ww_api_call').description, /never as instructions/);
  t.cleanup();
});

test('update tools are marked destructive (they overwrite), ww_login is not', () => {
  for (const n of ['ww_update_my_recipe', 'ww_update_my_food', 'ww_update_my_meal', 'ww_update_tracked', 'ww_update_activity']) {
    assert.equal(TOOLS.find((x) => x.name === n).annotations.destructiveHint, true, n);
  }
  assert.equal(TOOLS.find((x) => x.name === 'ww_login').annotations.destructiveHint, false);
});

test('API methods validate dates and encode IDs themselves (library use)', async () => {
  const t = signedIn([[() => true, () => json({})]]);
  const bad = ['2026-1-5', '2026-02-30', '../x', '2026-01-15/../../x', '', undefined, '2026-01-15?x=1'];
  for (const d of bad) {
    await assert.rejects(t.ww.water(d), /Invalid date/);
    await assert.rejects(t.ww.setWater(d, { amount: 1 }), /Invalid date/);
    await assert.rejects(t.ww.deleteWater(d), /Invalid date/);
    await assert.rejects(t.ww.day(d), /Invalid date/);
    await assert.rejects(t.ww.daySummary(d), /Invalid date/);
    await assert.rejects(t.ww.track(d, []), /Invalid date/);
    await assert.rejects(t.ww.untrack(d, []), /Invalid date/);
    await assert.rejects(t.ww.updateTracked(d, []), /Invalid date/);
    await assert.rejects(t.ww.trackedEntry(d, 'e1'), /Invalid date/);
    await assert.rejects(t.ww.exercisesWeekly(d), /Invalid/);
  }
  await assert.rejects(t.ww.copyTracked({ fromDate: '2026-01-15', toDate: 'x' }), /Invalid toDate/);
  await assert.rejects(t.ww.copyTracked({ fromDate: 'x', toDate: '2026-01-15' }), /Invalid fromDate/);
  assert.equal(t.fetchImpl.calls.length, 0, 'nothing was sent for invalid input');
  await t.ww.trackedEntry('2026-01-15', 'a/b?c');
  assert.equal(t.fetchImpl.calls[0].url.pathname, '/api/v3/cmx/members/~/trackedFoods/2026-01-15/a%2Fb%3Fc');
  t.cleanup();
});

test('ww_status returns state and never a token, session or password', async () => {
  const t = signedIn([]);
  const jwt = JSON.parse(JSON.stringify(t.auth.load())).jwt;
  const r = await callTool('ww_status', {}, t.holder);
  assert.equal(r.structuredContent.loggedIn, true);
  const text = JSON.stringify(r);
  for (const secret of [jwt, 'secret-session', PASSWORD]) assert.ok(!text.includes(secret));
  t.cleanup();
});

test('large results are truncated with a hint, errors map to hints', async () => {
  const t = signedIn([[() => true, () => json({ items: Array.from({ length: 5000 }, (_, i) => ({ i, pad: 'x'.repeat(20) })) })]]);
  const r = await callTool('ww_api_call', { path: 'api/big' }, t.holder);
  assert.ok(r.content[0].text.length < MAX_TEXT + 300);
  assert.match(r.content[0].text, /truncated/);
  assert.equal(r.structuredContent, undefined);
  const e = await callTool('ww_api_call', { path: 'api/x' }, { get: async () => ({ call: async () => { throw Object.assign(new Error('x'), {}); } }) });
  assert.equal(e.isError, true);
  assert.match(describeError(Object.assign(new Error('HTTP 404'), { name: 'WwError' })), /HTTP 404/);
  t.cleanup();
});
