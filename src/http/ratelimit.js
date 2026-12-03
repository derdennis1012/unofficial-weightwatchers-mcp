/** Fixed-window rate limiter per client address (in memory). `limit` 0 switches it off. */

export function createRateLimiter({ limit = 120, windowMs = 60_000, now = Date.now } = {}) {
  const hits = new Map();
  return {
    /** @returns {{ ok: boolean, retryAfterSec: number }} */
    take(id) {
      if (!limit) return { ok: true, retryAfterSec: 0 };
      const t = now();
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
      let e = hits.get(id);
      if (!e || e.reset <= t) {
        e = { count: 0, reset: t + windowMs };
        hits.set(id, e);
      }
      e.count += 1;
      return { ok: e.count <= limit, retryAfterSec: Math.max(1, Math.ceil((e.reset - t) / 1000)) };
    },
  };
}
