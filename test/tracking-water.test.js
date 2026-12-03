import test from 'node:test';
import assert from 'node:assert/strict';
import { callTool } from '../src/mcp/server.js';
import { fixture, json, on, signedIn } from './helpers.js';

const TRACKED = (d) => `/api/v3/cmx/members/~/trackedFoods/${d}`;
const MYDAY = (d) => `/api/v3/cmx/operations/composed/members/~/my-day/${d}`;
const body = (call) => JSON.parse(call.body);

/** A my-day answer built from the my-day-log sample: one evening entry (a member food). */
const dayWithEntry = () => ({ today: { trackedFoods: { evening: fixture('my-day-log.response').trackedFoods.today } } });

test('ww_update_tracked patches amount and slot, taking the rest from the current day', async () => {
  const req = fixture('track-patch.request');
  const t = signedIn([on('GET', MYDAY('2026-01-15'), () => json(dayWithEntry())), on('PATCH', TRACKED('2026-01-15'), () => new Response('', { status: 200 }))]);
  const r = await callTool('ww_update_tracked', { date: '2026-01-15', entries: [{ entryId: req[0].entryId, portionSize: 3, timeOfDay: 'evening' }] }, t.holder);
  assert.equal(r.isError, undefined);
  assert.deepEqual(body(t.fetchImpl.calls.find((c) => c.method === 'PATCH')), req);
  t.cleanup();
});

test('ww_update_tracked keeps what is not changed and reports unknown or unchangeable entries', async () => {
  const day = dayWithEntry();
  const entry = day.today.trackedFoods.evening[0];
  const quick = { entryId: 'quick-1', name: 'Quick', points: 2 };
  day.today.trackedFoods.anytime = [quick];
  const t = signedIn([on('GET', MYDAY('2026-01-15'), () => json(day)), on('PATCH', TRACKED('2026-01-15'), () => new Response('', { status: 200 }))]);
  await callTool('ww_update_tracked', { date: '2026-01-15', entries: [{ entryId: entry.entryId, timeOfDay: 'morning' }] }, t.holder);
  const sent = body(t.fetchImpl.calls.find((c) => c.method === 'PATCH'))[0];
  assert.equal(sent.portionSize, entry.portionSize);
  assert.equal(sent.timeOfDay, 'morning');

  const calls = t.fetchImpl.calls.length;
  for (const [entries, pattern] of [
    [[{ entryId: 'nope', portionSize: 1 }], /no such entry/],
    [[{ entryId: 'quick-1', portionSize: 1 }], /quick adds/],
    [[{ entryId: entry.entryId }], /portionSize and\/or timeOfDay/],
  ]) {
    const r = await callTool('ww_update_tracked', { date: '2026-01-15', entries }, t.holder);
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, pattern);
  }
  assert.equal(t.fetchImpl.calls.filter((c) => c.method === 'PATCH').length, 1, 'no further PATCH');
  assert.ok(t.fetchImpl.calls.length > calls);
  t.cleanup();
});

test('ww_copy_tracked reads the source day and tracks the entries on the target day', async () => {
  const day = dayWithEntry();
  day.today.trackedFoods.anytime = [{ entryId: 'quick-1', name: 'Quick', points: 2 }];
  day.today.trackedFoods.midday = [{ entryId: 'weird', name: 'No reference' }];
  const entry = day.today.trackedFoods.evening[0];
  const t = signedIn([
    on('GET', MYDAY('2026-01-14'), () => json(day)),
    on('GET', MYDAY('2026-01-15'), () => json({ today: { trackedFoods: {} } })),
    on('POST', TRACKED('2026-01-15'), () => new Response('"Created"', { status: 200 })),
  ]);
  const r = await callTool('ww_copy_tracked', { fromDate: '2026-01-14', toDate: '2026-01-15' }, t.holder);
  assert.equal(r.isError, undefined);
  const sent = body(t.fetchImpl.calls.find((c) => c.method === 'POST'));
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], { _id: entry._id, versionId: entry.versionId, sourceType: entry.sourceType, portionId: entry.portionId, portionSize: entry.portionSize, timeOfDay: 'evening', name: entry.name });
  assert.deepEqual(sent[1], { name: 'Quick', points: 2, timeOfDay: 'anytime', isQuickAdd: true });
  assert.equal(r.structuredContent.copied, 2);
  assert.deepEqual(r.structuredContent.skipped.map((s) => s.entryId), ['weird']);
  assert.ok(r.structuredContent.day);
  t.cleanup();
});

test('ww_copy_tracked filters by slot and entry and can move into another slot', async () => {
  const day = dayWithEntry();
  const entry = day.today.trackedFoods.evening[0];
  day.today.trackedFoods.morning = [{ ...entry, entryId: 'other', timeOfDay: 'morning' }];
  const t = signedIn([
    on('GET', MYDAY('2026-01-14'), () => json(day)),
    on('GET', MYDAY('2026-01-15'), () => json({ today: { trackedFoods: {} } })),
    on('POST', TRACKED('2026-01-15'), () => new Response('"Created"', { status: 200 })),
  ]);
  await callTool('ww_copy_tracked', { fromDate: '2026-01-14', toDate: '2026-01-15', slot: 'morning', toTimeOfDay: 'midday' }, t.holder);
  let sent = body(t.fetchImpl.calls.find((c) => c.method === 'POST'));
  assert.deepEqual(sent.map((i) => i.timeOfDay), ['midday']);
  const r = await callTool('ww_copy_tracked', { fromDate: '2026-01-14', toDate: '2026-01-15', entryIds: [entry.entryId, 'missing'] }, t.holder);
  sent = body(t.fetchImpl.calls.filter((c) => c.method === 'POST').at(-1));
  assert.equal(sent.length, 1);
  assert.match(r.structuredContent.skipped[0].reason, /not on 2026-01-14/);
  t.cleanup();
});

test('ww_copy_tracked refuses to double a day onto itself', async () => {
  const t = signedIn([]);
  const r = await callTool('ww_copy_tracked', { fromDate: '2026-01-14', toDate: '2026-01-14' }, t.holder);
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /same/);
  assert.equal(t.fetchImpl.calls.length, 0);
  t.cleanup();
});

test('water: get, set (reports the previous value) and delete', async () => {
  const W = '/api/v1/cmx/members/~/water/2026-01-15';
  const set = fixture('water-post.request');
  let stored = {};
  const t = signedIn([
    on('GET', W, () => json(stored)),
    on('POST', W, (u, init) => {
      stored = { ...fixture('water.response'), ...JSON.parse(init.body) };
      return json(stored);
    }),
    on('DELETE', W, () => new Response('', { status: 200 })),
  ]);
  let r = await callTool('ww_get_water', { date: '2026-01-15' }, t.holder);
  assert.deepEqual(r.structuredContent, { date: '2026-01-15', logged: false });

  r = await callTool('ww_set_water', { date: '2026-01-15', servings: set.amount, servingSizeMl: set.servingSize }, t.holder);
  assert.deepEqual(body(t.fetchImpl.calls.find((c) => c.method === 'POST')), set);
  assert.equal(r.structuredContent.totalMl, 500);
  assert.deepEqual(r.structuredContent.previous, { date: '2026-01-15', logged: false });

  r = await callTool('ww_set_water', { date: '2026-01-15', servings: 3 }, t.holder);
  assert.equal(r.structuredContent.previous.servings, 2, 'set replaces, and says what it replaced');
  assert.equal(r.structuredContent.servings, 3);
  assert.equal(body(t.fetchImpl.calls.filter((c) => c.method === 'POST').at(-1)).servingSize, 250);

  r = await callTool('ww_delete_water', { date: '2026-01-15' }, t.holder);
  assert.deepEqual(r.structuredContent, { cleared: '2026-01-15' });
  t.cleanup();
});
