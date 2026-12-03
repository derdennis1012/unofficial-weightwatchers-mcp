/**
 * Basic use: sign in, read a day, search, track.
 *
 *   WW_EMAIL=you@example.com WW_PASSWORD=... node examples/basic.mjs     (real account)
 *   node examples/basic.mjs --mock                                         (offline, invented data)
 */

import { WeightWatchers, MemoryStorage, today } from 'unofficial-weightwatchers-mcp';
import { createMockFetch } from './mock-ww.mjs';

const mock = process.argv.includes('--mock');
const email = mock ? 'demo@example.test' : process.env.WW_EMAIL;
const password = mock ? 'demo-password' : process.env.WW_PASSWORD;
if (!email || !password) throw new Error('Set WW_EMAIL and WW_PASSWORD (or use --mock).');

// MemoryStorage keeps the session in this process only: nothing is written to disk.
const ww = await WeightWatchers.login({
  email,
  password,
  region: 'de',
  storage: new MemoryStorage(),
  ...(mock ? { fetchImpl: createMockFetch() } : {}),
});

const day = await ww.daySummary(today());
console.log('points left today:', day.pointsDetails?.dailyPointsRemaining);

const { hits } = await ww.search('apple', { limit: 3 });
console.log('first hit:', hits[0]?.name);

if (mock) {
  await ww.track(today(), [{ name: 'Quick snack', points: 3, timeOfDay: 'morning', isQuickAdd: true }]);
  console.log('tracked points:', (await ww.tracked(today())).totalPoints);
}
