/**
 * Lightweight bounded in-memory sliding-window rate limiter (60s window).
 * Safe for low-RAM servers (2 GB VPS): auto-evicts expired entries.
 */
export function createRateLimiter({ maxRequests = 90, windowMs = 60_000, maxKeys = 10_000 } = {}) {
  const hits = new Map();
  let lastSweep = Date.now();

  function sweep(now) {
    if (now - lastSweep < windowMs && hits.size < maxKeys) return;
    lastSweep = now;
    const cutoff = now - windowMs;
    for (const [key, list] of hits) {
      while (list.length > 0 && list[0] <= cutoff) list.shift();
      if (list.length === 0) hits.delete(key);
    }
    while (hits.size > maxKeys) {
      const oldestKey = hits.keys().next().value;
      if (oldestKey === undefined) break;
      hits.delete(oldestKey);
    }
  }

  function allow(key, now = Date.now()) {
    sweep(now);
    const cutoff = now - windowMs;
    let list = hits.get(key);
    if (!list) {
      list = [];
      hits.set(key, list);
    }
    while (list.length > 0 && list[0] <= cutoff) list.shift();
    if (list.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
      return { ok: false, retryAfterSec };
    }
    list.push(now);
    return { ok: true, remaining: maxRequests - list.length };
  }

  return { allow };
}
