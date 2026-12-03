/** Compile-only check of the public types (npm run typecheck). Never executed. */

import {
  WeightWatchers,
  MemoryStorage,
  FileStorage,
  WWApiError,
  WWAuthError,
  type DaySummary,
  type TrackedDay,
  type SessionStorage,
} from 'unofficial-weightwatchers-mcp';
import { WeightWatchers as EdgeClient } from 'unofficial-weightwatchers-mcp/web';

async function main(): Promise<void> {
  const storage: SessionStorage = new MemoryStorage();
  const ww = await WeightWatchers.login({ email: 'a@example.test', password: 'x', region: 'de', storage, onSessionChange: (s) => void s.tokenId });
  const day: DaySummary = await ww.daySummary('2026-01-15');
  const left: number | undefined = day.pointsDetails?.dailyPointsRemaining;
  const tracked: TrackedDay = await ww.tracked('2026-01-15');
  const first = tracked.meals.morning[0]?.name;
  await ww.track('2026-01-15', [{ name: 'Snack', points: 2, timeOfDay: 'anytime', isQuickAdd: true }]);
  await ww.setWater('2026-01-15', { amount: 4 });
  const hits = (await ww.search('apple', { limit: 5 })).hits.map((h) => h._id);
  const pts = await ww.calculatePoints({ nutrition: { calories: 100, protein: 5 } });
  const session = await ww.session();
  const again = await EdgeClient.resume({ tokenId: String(session?.tokenId), storage: new FileStorage() });
  void [left, first, hits, pts.points, again];
  try {
    await ww.memberRecipes({ limit: 10 });
  } catch (err) {
    if (err instanceof WWApiError) console.log(err.status, err.code);
    else if (err instanceof WWAuthError) console.log(err.code);
  }
}
void main();
