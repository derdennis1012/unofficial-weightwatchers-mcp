/**
 * An offline stand-in for the WeightWatchers API, for the examples and tests. Pass it as `fetchImpl`.
 * All data is invented. Never used against the real service.
 */

const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Unsigned JWT-shaped token valid for an hour. */
export function mockJwt(sub = 'member-demo') {
  return `${enc({ alg: 'none' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + 3600, n: Math.random() })}.sig`;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** @param {{ password?: string }} [o] */
export function createMockFetch({ password = 'demo-password' } = {}) {
  const tracked = [];
  const fn = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.href);
    const method = init.method ?? 'GET';
    if (url.pathname === '/login-apis/v1/authenticate') {
      const { password: given } = JSON.parse(init.body);
      return given === password ? json({ data: { tokenId: 'tok-demo' } }) : json({ message: 'Invalid credentials' }, 401);
    }
    if (url.pathname === '/openam/oauth2/authorize') {
      if (!String(init.headers?.cookie).includes('tok-demo')) return new Response(null, { status: 401 });
      return new Response(null, { status: 302, headers: { location: `https://cmx.weightwatchers.de/auth#id_token=${mockJwt()}&state=x` } });
    }
    if (url.pathname.includes('/my-day-summary/')) {
      const used = tracked.reduce((n, e) => n + e.points, 0);
      return json({ date: url.pathname.split('/').pop(), pointsDetails: { dailyPointTarget: 30, dailyPointsUsed: used, dailyPointsRemaining: 30 - used } });
    }
    if (url.pathname.includes('/my-day/')) {
      return json({ today: { trackedFoods: { morning: tracked.map((e, i) => ({ entryId: `e${i}`, _id: 'f1', name: e.name, points: e.points, sourceType: 'WWFOOD' })), midday: [], evening: [], anytime: [] } } });
    }
    if (url.pathname.startsWith('/api/v3/cmx/members/~/trackedFoods/') && method === 'POST') {
      tracked.push(...JSON.parse(init.body));
      return json({});
    }
    if (url.pathname === '/api/v3/search/foods') return json({ hits: [{ _id: 'f1', name: 'Apple', sourceType: 'WWFOOD', points: 0 }] });
    return json({ message: `mock: no route for ${method} ${url.pathname}` }, 404);
  };
  fn.tracked = tracked;
  return fn;
}
