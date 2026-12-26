/**
 * The city on Cloudflare's free plan. The page and its tiles are static files, which cost nothing however many people come
 * and never reach this code. Only /api/* does: it goes to one Durable Object (hub.ts), which holds the live city for everyone.
 */
import type { Env } from './env.ts';
export { Hub } from './hub.ts';

const json = (o: unknown, status: number, h: Record<string, string> = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
/** answers that are the same for everyone, kept at the edge: seconds */
const SHARED: [RegExp, number][] = [[/^\/api\/sources$/, 60], [/^\/api\/history\/(block|context|range)$/, 0], [/^\/api\/img$/, 0]];

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && u.pathname === '/api/tally')) return json({ error: 'method not allowed' }, 405);
    const hub = () => env.HUB.get(env.HUB.idFromName('city'), { locationHint: 'wnam' }).fetch(req);
    try {
      if (!SHARED.some(([re]) => re.test(u.pathname)) || req.method !== 'GET') return await hub();
      const cache = (caches as unknown as { default: Cache }).default, key = new Request(u.toString()), hit = await cache.match(key); if (hit) return hit;
      const r = await hub(); if (r.ok && /max-age=[1-9]/.test(r.headers.get('cache-control') ?? '')) ctx.waitUntil(cache.put(key, r.clone()));
      return r;
    } catch (e) { console.error(u.pathname, String(e)); return json({ error: 'busy', why: String(e).slice(0, 200) }, 503, { 'retry-after': '30' }); }
  },
  // the city is kept awake, so its last two days can be replayed and nobody arrives to an empty one
  async scheduled(_e, env) { await env.HUB.get(env.HUB.idFromName('city'), { locationHint: 'wnam' }).fetch('https://city/api/health'); },
} satisfies ExportedHandler<Env>;
