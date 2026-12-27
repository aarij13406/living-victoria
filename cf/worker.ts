/**
 * The city on Cloudflare's free plan. The page and its tiles are static files, which cost nothing however many people come
 * and never reach this code. Only /api/* does: it goes to one Durable Object (hub.ts), which holds the live city for everyone.
 */
import type { Env } from './env.ts';
import { HOSTS, REGISTRY } from './known.gen.ts';
import { Counts } from './tally.ts';
export { Hub } from './hub.ts';

const json = (o: unknown, status: number, h: Record<string, string> = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
/** answers that are the same for everyone, kept at the edge: seconds */
const SHARED: [RegExp, number][] = [[/^\/api\/sources$/, 60], [/^\/api\/history\/(block|context|range)$/, 0], [/^\/api\/img$/, 0]];

const same = (req: Request) => { const s = req.headers.get('sec-fetch-site'); return !s || s === 'same-origin'; }, UA = { 'user-agent': 'living-victoria (+https://github.com/aarij13406/living-victoria)' };
/** One answer from a feed, passed on as it is and shared by everyone for a few seconds. Only the feeds this city uses: see known.gen.ts. */
async function feed(target: string, keep: number): Promise<Response> {
  const r = await fetch(target, { headers: { ...UA, accept: '*/*' }, signal: AbortSignal.timeout(20000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': keep, '300-599': 0 } } } as RequestInit);
  if (Number(r.headers.get('content-length') ?? 0) > 20e6) return json({ error: 'too long' }, 502);
  return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}
/** buses and ships move, the rest can wait */
const FAST = /^(bct\.tmix\.se\/gtfs-realtime|ais\.openwaters\.io|opendata\.adsb\.fi|api\.adsb\.lol)/;
/** what a camera or a wildlife photo may be fetched from */
const PICTURES = /^https:\/\/(www\.drivebc\.ca\/images\/|(www\.)?uvec\.ca\/|inaturalist-open-data\.s3\.amazonaws\.com\/photos\/|static\.inaturalist\.org\/photos\/)/;
const counts = new Counts('America/Vancouver', async () => { const r = await feed('https://www.uvec.ca/data/companies.json', 3600), j: any = await r.json(); return (Array.isArray(j) ? j : j.companies ?? j.places ?? []).map((p: any) => String(p.name ?? '').trim()).filter(Boolean); });
async function count(req: Request, db: D1Database, u: URL): Promise<Response> {
  if (u.pathname === '/api/stats') return json(await counts.read(db), 200);
  const o = req.headers.get('origin'); if (req.method !== 'POST') return json({ error: 'post only' }, 405); if (o && new URL(o).host !== u.host) return json({ error: 'not from here' }, 403); if (Number(req.headers.get('content-length') ?? 0) > 4000) return json({ error: 'too long' }, 413);
  return (await counts.take(db, await req.text(), req.headers.get('cf-connecting-ip') ?? '')) ? new Response(null, { status: 204 }) : json({ error: 'no' }, 429);
}
async function direct(req: Request, env: Env, u: URL): Promise<Response | null> {
  if (env.DB && (u.pathname === '/api/tally' || u.pathname === '/api/stats')) return count(req, env.DB, u);
  if (u.pathname.startsWith('/api/feed-kept/')) { const n = /^\/api\/feed-kept\/([\w-]+\.json)$/.exec(u.pathname)?.[1]; return n && same(req) ? feed(`${env.FEED_MIRROR}/${n}`, 900) : json({ error: 'no' }, 403); }
  if (u.pathname === '/api/feed') {
    let t: URL; try { t = new URL(u.searchParams.get('u') ?? ''); } catch { return json({ error: 'bad address' }, 400); }
    if (!same(req) || t.protocol !== 'https:' || t.port || t.username || !HOSTS.includes(t.host)) return json({ error: 'not allowed' }, 403);
    return feed(t.href, FAST.test(t.host + t.pathname) ? 10 : 240);
  }
  if (u.pathname === '/api/img') {
    const p = u.searchParams.get('u') ?? ''; if (!PICTURES.test(p)) return null; // anything else is for the hub to judge
    const r = await feed(p, 60), type = r.headers.get('content-type') ?? ''; if (!r.ok || !/^image\/(png|jpe?g|gif|webp)/.test(type)) return new Response(null, { status: 502 });
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff' } });
  }
  return null;
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && u.pathname === '/api/tally')) return json({ error: 'method not allowed' }, 405);
    const hub = () => env.HUB.get(env.HUB.idFromName('city'), { locationHint: 'wnam' }).fetch(req);
    try {
      const d = await direct(req, env, u); if (d) return d;
      if (!SHARED.some(([re]) => re.test(u.pathname)) || req.method !== 'GET') return await hub();
      const cache = (caches as unknown as { default: Cache }).default, key = new Request(u.toString()), hit = await cache.match(key); if (hit) return hit;
      const r = await hub(); if (r.ok && /max-age=[1-9]/.test(r.headers.get('cache-control') ?? '')) ctx.waitUntil(cache.put(key, r.clone()));
      return r;
    } catch (e) { if (u.pathname === '/api/sources') return json(REGISTRY.map((r: object) => ({ ...r, health: null, lastSuccess: null, reliability: null })), 200); console.error(u.pathname, String(e)); return json({ error: 'busy', why: String(e).slice(0, 200) }, 503, { 'retry-after': '30' }); }
  },
} satisfies ExportedHandler<Env>;
