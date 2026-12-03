import test from 'node:test';
import assert from 'node:assert/strict';
import { callTool } from '../src/mcp/server.js';
import { assertNotFuture, defaultTime, normalizeTime } from '../src/api/activity.js';
import { API_HOST, fixture, json, on, signedIn } from './helpers.js';

const HTS = '/v1/health-tracking';
const body = (call) => JSON.parse(call.body);
const PAST = '2026-12-03';

test('activity helpers: future check, time defaults and normalisation', () => {
  const now = new Date(2026, 0, 15, 9, 5, 30);
  assert.throws(() => assertNotFuture('2026-01-16', now), /future/);
  assert.doesNotThrow(() => assertNotFuture('2026-01-15', now));
  assert.doesNotThrow(() => assertNotFuture('2025-01-15', now));
  assert.equal(defaultTime('2026-01-15', now), '09:05:00');
  assert.equal(defaultTime('2026-01-10', now), '12:00:00');
  assert.equal(normalizeTime('18:30'), '18:30:00');
  assert.equal(normalizeTime('18:30:15'), '18:30:15');
});

test('ww_search_activity searches on the cmx host and adds the intensity from the details', async () => {
  const t = signedIn([
    on('GET', '/api/v6/search/segmented', () => json(fixture('search-segmented-activities.response')), 'cmx.weightwatchers.de'),
    [(u) => u.host === API_HOST && u.pathname.startsWith(`${HTS}/activities/`), () => json(fixture('hts-activity.response'))],
  ]);
  const r = await callTool('ww_search_activity', { query: 'walking', limit: 5 }, t.holder);
  assert.equal(r.isError, undefined);
  const q = t.fetchImpl.calls[0].url.searchParams;
  assert.deepEqual([q.get('searchIndex'), q.get('hitsPerPage'), q.get('query')], ['activities', '5', 'walking']);
  const [first] = r.structuredContent.activities;
  assert.ok(first.activityId);
  assert.equal(first.name, 'Bergauf gehen');
  assert.equal(first.descriptor, 'mittlere Intensität');
  assert.equal(first.metValue, 5.3);
  t.cleanup();
});

test('ww_search_activity still answers when the details fail, and strips the highlight markup', async () => {
  const t = signedIn([
    on('GET', '/api/v6/search/segmented', () => json(fixture('search-segmented-activities.response'))),
    [(u) => u.host === API_HOST, () => new Response('boom', { status: 502 })],
  ]);
  const r = await callTool('ww_search_activity', { query: 'gehen' }, t.holder);
  assert.equal(r.structuredContent.activities[0].name, 'Bergauf gehen');
  assert.equal(r.structuredContent.activities[0].descriptor, null);
  t.cleanup();
});

test('ww_calculate_activity_points posts to the preview endpoint on api.ww.com', async () => {
  const t = signedIn([on('POST', `${HTS}/calculate-points/activity`, () => json(fixture('hts-calculate-points-activity.response')), API_HOST)]);
  const r = await callTool('ww_calculate_activity_points', { activityId: 'a1', minutes: 30, date: PAST }, t.holder);
  assert.deepEqual(body(t.fetchImpl.calls[0]), { activityId: 'a1', minutes: 30, date: PAST });
  assert.equal(r.structuredContent.points, 3);
  t.cleanup();
});

test('ww_activity_week lists exercises with their IDs and the daily totals', async () => {
  const t = signedIn([on('GET', `${HTS}/exercises/weekly`, () => json(fixture('hts-exercises-weekly.response')), API_HOST)]);
  const r = await callTool('ww_activity_week', { startDate: PAST }, t.holder);
  assert.equal(t.fetchImpl.calls[0].url.searchParams.get('startDate'), PAST);
  const [e] = r.structuredContent.exercises;
  assert.deepEqual([e.name, e.minutes, e.points, e.date, e.time], ['Bergauf gehen', 30, 3, PAST, '06:00:00']);
  assert.ok(e.exerciseId && e.activityId);
  assert.equal(r.structuredContent.daily.minutes[PAST], 30);
  t.cleanup();
});

test('ww_log_activity refuses future dates before any request', async () => {
  const t = signedIn([]);
  const r = await callTool('ww_log_activity', { activityId: 'a1', minutes: 30, date: '2999-01-01' }, t.holder);
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /future/);
  assert.equal(t.fetchImpl.calls.length, 0);
  const u = await callTool('ww_update_activity', { exerciseId: 'e1', minutes: 30, date: '2999-01-01', time: '10:00' }, t.holder);
  assert.equal(u.isError, true);
  assert.equal(t.fetchImpl.calls.length, 0);
  t.cleanup();
});

test('ww_log_activity posts the exercise and confirms it by reading the week back', async () => {
  const req = fixture('hts-exercise.request');
  const week = fixture('hts-exercises-weekly.response');
  let posted = false;
  const t = signedIn([
    on('POST', `${HTS}/exercises`, () => ((posted = true), json({})), API_HOST),
    on('GET', `${HTS}/exercises/weekly`, () => json(posted ? week : { metrics: {}, exercises: [] }), API_HOST),
  ]);
  const activityId = week.exercises[0].activityId;
  const r = await callTool('ww_log_activity', { activityId, minutes: 30, date: PAST, time: '10:00' }, t.holder);
  assert.equal(r.isError, undefined);
  assert.deepEqual(body(t.fetchImpl.calls.find((c) => c.method === 'POST')), { activityId, minutes: 30, trackDate: PAST, trackTime: req.trackTime });
  assert.equal(r.structuredContent.stored, true);
  assert.ok(r.structuredContent.exercise.exerciseId);
  t.cleanup();
});

test('ww_log_activity says so when WW answered but stored nothing', async () => {
  const week = fixture('hts-exercises-weekly.response');
  const t = signedIn([on('POST', `${HTS}/exercises`, () => json({}), API_HOST), on('GET', `${HTS}/exercises/weekly`, () => json({ exercises: [] }), API_HOST)]);
  const r = await callTool('ww_log_activity', { activityId: week.exercises[0].activityId, minutes: 30, date: PAST }, t.holder);
  assert.equal(r.structuredContent.stored, false);
  assert.match(r.structuredContent.note, /not in the week view/);
  t.cleanup();
});

test('ww_update_activity sends minutes, date and time; ww_delete_activity deletes', async () => {
  const t = signedIn([
    on('PATCH', `${HTS}/exercises/e1`, () => json(fixture('hts-exercise-patch.response')), API_HOST),
    on('DELETE', `${HTS}/exercises/e1`, () => new Response('"OK"', { status: 200 }), API_HOST),
  ]);
  let r = await callTool('ww_update_activity', { exerciseId: 'e1', minutes: 20, date: PAST, time: '06:00' }, t.holder);
  assert.deepEqual(body(t.fetchImpl.calls[0]), { minutes: 20, trackDate: PAST, trackTime: '06:00:00' });
  assert.equal(r.structuredContent.points, 2);
  r = await callTool('ww_delete_activity', { exerciseId: 'e1' }, t.holder);
  assert.deepEqual(r.structuredContent, { deleted: 'e1' });
  t.cleanup();
});

test('weight: entries newest first with a limit, status with goal; no write tool exists', async () => {
  const t = signedIn([
    on('GET', '/api/v1/cmx/members/~/weightEntries', () => json(fixture('weightEntries.response').reverse())),
    on('GET', '/v1/weights/track/status', () => json(fixture('weights-track-status.response')), API_HOST),
    on('GET', '/api/v3/cmx/members/~/settings/weight', () => json(fixture('settings-weight.response'))),
  ]);
  let r = await callTool('ww_weight_entries', { limit: 1 }, t.holder);
  assert.equal(r.structuredContent.total, 2);
  assert.deepEqual(r.structuredContent.entries.map((e) => e.date), ['2026-01-12']);
  assert.equal(r.structuredContent.entries[0].weight, 70.0);

  r = await callTool('ww_weight_status', {}, t.holder);
  assert.deepEqual(r.structuredContent, {
    units: 'kgs',
    current: { weight: 70.0, date: '2026-01-12' },
    changeSinceStart: -2,
    changeSinceLastWeighIn: -0.5,
    goal: 65,
    startWeight: 72,
    startDate: '2026-01-05',
    weighInDay: 'Monday',
  });
  assert.ok(!JSON.stringify(r).includes('additionalSettings'));
  assert.ok(t.fetchImpl.calls.every((c) => c.method === 'GET'), 'weight is read only');

  const t2 = signedIn([
    on('GET', '/v1/weights/track/status', () => json(fixture('weights-track-status.response')), API_HOST),
    on('GET', '/api/v3/cmx/members/~/settings/weight', () => new Response('x', { status: 500 })),
  ]);
  r = await callTool('ww_weight_status', {}, t2.holder);
  assert.equal(r.structuredContent.goal, null);
  assert.equal(r.structuredContent.current.weight, 70.0);
  t.cleanup();
  t2.cleanup();
});
