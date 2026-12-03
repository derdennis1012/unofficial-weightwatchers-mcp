/**
 * Next.js route handler (app/api/ww/day/route.ts) on the Node runtime. The browser calls this
 * route; the route calls WeightWatchers. Replace `loadSession`/`saveSession` with your database
 * (encrypted) and `getUserId` with your auth.
 */

import { WeightWatchers, WWAuthError, type Session, type SessionStorage } from 'unofficial-weightwatchers-mcp';

export const runtime = 'nodejs';

declare function getUserId(req: Request): Promise<string>;
declare function loadSession(userId: string): Promise<Session | null>;
declare function saveSession(userId: string, session: Session | null): Promise<void>;

const storageFor = (userId: string): SessionStorage => ({
  load: () => loadSession(userId),
  save: (session) => saveSession(userId, session),
});

export async function GET(req: Request): Promise<Response> {
  const userId = await getUserId(req);
  const ww = new WeightWatchers({ storage: storageFor(userId) });
  const date = new URL(req.url).searchParams.get('date') ?? new Date().toISOString().slice(0, 10);
  try {
    const day = await ww.daySummary(date);
    return Response.json({ remaining: day.pointsDetails?.dailyPointsRemaining ?? null });
  } catch (err) {
    if (err instanceof WWAuthError) return Response.json({ error: err.code }, { status: 401 });
    throw err;
  }
}

export async function POST(req: Request): Promise<Response> {
  const userId = await getUserId(req);
  const { email, password } = (await req.json()) as { email: string; password: string };
  await WeightWatchers.login({ email, password, storage: storageFor(userId) });
  return Response.json({ ok: true });
}
