import { DurableObject } from 'cloudflare:workers';
import { constants, deflateRawSync } from 'node:zlib';
import './city.gen.ts';
import type { Env } from './env.ts';
import type { Store } from '../server/src/core/store.ts';
import type { Runner } from '../server/src/core/runtime.ts';
import type { Intelligence } from '../server/src/intel/engine.ts';
import type { SourceRecord } from '../shared/model.ts';
import { CfDb } from './db.ts';
import { Tally } from './tally.ts';
import { CITY } from '../shared/city.ts';

/**
 * The live city: the same feeds, store and rules as server/src/main.ts, held by one Durable Object and streamed to everyone.
 * While someone watches, it is woken every ten seconds by its own alarm, which also gives each round its own allowance of
 * requests and computing. When nobody does it sleeps, and it never streams for more than AWAKE hours a day: the free plan
 * counts the time it is awake, and once that is spent nothing here answers, the visitor counts included. A page that gets
 * no stream holds the live city itself (web/src/solo).
 */
const AWAKE = 9 * 3600, LINGER = 60e3;
const BEAT = 10e3, FLUSH = 1500, FRAME = 30e3, MAX = 1500, PER_IP = 8;
/** the head of a gzip stream; what follows is packed in blocks that stand on their own, so each is made once and sent to all */
const HEAD = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
const enc = new TextEncoder(), pack = (s: string) => new Uint8Array(deflateRawSync(s, { level: 6, finishFlush: constants.Z_FULL_FLUSH }));
interface Viewer { c: ReadableStreamDefaultController<Uint8Array>; gz: boolean; ip: string }

export class Hub extends DurableObject<Env> {
  private store!: Store; private runners: Runner[] = []; private registry: SourceRecord[] = []; private intel!: Intelligence; private db!: CfDb; private tally!: Tally; private names = { at: 0, set: new Set<string>() };
  private due = new Map<string, number>(); private busy = new Set<string>(); private seen = new Map<string, string>(); private viewers = new Set<Viewer>(); private snap: { raw: string; gz: Uint8Array } | null = null;
  private at = { flush: 0, clock: 0, frame: 0, events: 0, prune: 0, intel: 0 }; private born = Date.now(); private beatAt = 0; private img = { at: 0, set: new Set<string>() };

  private on = false; private getting: Promise<void> | null = null; private timer: ReturnType<typeof setInterval> | undefined; private wanted = 0; private used = { day: '', s: 0, at: 0, saved: 0 };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); this.db = new CfDb(ctx.storage.sql); this.tally = new Tally(ctx.storage.sql, CITY.tz);
    this.names.set = new Set((this.db.kvGet('names') as string[] | undefined) ?? []); const u = this.db.kvGet('awake'); if (u) this.used = { ...u, at: 0, saved: 0 };
  }
  /** seconds awake since midnight UTC, when the free allowance starts again */
  private spent(now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10), U = this.used; if (U.day !== day) this.used = { day, s: 0, at: this.on ? now : 0, saved: 0 }; else if (U.at) { U.s += (now - U.at) / 1000; U.at = this.on ? now : 0; }
    return this.used.s;
  }
  private load() {
    // the feeds are read here and not at the top: some make a random salt as they load, which Cloudflare allows only once a request is running
    return (this.getting ??= (async () => {
      const [{ ADAPTERS, REGISTRY, RULES }, { Store }, { Runner }, { Intelligence }] = await Promise.all([import('./feeds.gen.ts'), import('../server/src/core/store.ts'), import('../server/src/core/runtime.ts'), import('../server/src/intel/engine.ts')]);
      const db = this.db; this.store = new Store(); this.registry = REGISTRY; this.intel = new Intelligence(this.store, db as any, RULES);
      this.store.onDelta((d) => { this.snap = null; if (this.viewers.size) this.send(`event: d\ndata: ${JSON.stringify(d)}\n\n`); });
      const off = process.env.DISABLE_ADAPTERS ? new RegExp(process.env.DISABLE_ADAPTERS.split(',').join('|')) : null;
      ADAPTERS.filter((a) => !off?.test(a.id)).forEach((a, i) => { const r = new Runner(a, this.store, db as any, process.env, (_f, ms) => { this.due.set(a.id, Date.now() + ms); return 0 as any; }); this.runners.push(r); r.start(i * 150); });
    })().catch((e) => { this.getting = null; throw e; }));
  }
  /** false when today's hours are used up */
  private async wake() {
    this.wanted = Date.now(); if (this.spent() > AWAKE) return false; await this.load(); if (this.on) return true;
    this.on = true; this.used.at = this.born = this.beatAt = Date.now(); this.timer = setInterval(() => this.pulse(), FLUSH); await this.ctx.storage.setAlarm(Date.now() + 100); return true;
  }
  private async rest() {
    this.spent(); this.on = false; this.used.at = 0; clearInterval(this.timer); for (const v of this.viewers) try { v.c.close(); } catch { /* gone already */ } this.viewers.clear(); await this.ctx.storage.deleteAlarm();
    this.safe('rest', () => { this.db.kvSet('awake', { day: this.used.day, s: this.used.s }); this.db.save(true); this.tally.save(true); });
  }

  /** the city's heartbeat: ask each feed whose time has come */
  async alarm() {
    if (!this.on) { this.safe('tally', () => this.tally.save(true)); return; } this.safe('tally', () => this.tally.save()); const spent = this.spent(); if (spent > AWAKE || (!this.viewers.size && Date.now() - this.wanted > LINGER)) return this.rest();
    await this.ctx.storage.setAlarm(Date.now() + BEAT); this.beatAt = Date.now(); const now = this.beatAt;
    for (const r of this.runners) {
      const id = r.adapter.id; if (this.busy.has(id) || r.health.state === 'dormant' || (this.due.get(id) ?? Infinity) > now + BEAT / 2) continue;
      this.due.delete(id); this.busy.add(id); void r.tick().catch((e) => console.error(id, String(e))).finally(() => this.busy.delete(id));
    }
    this.safe('keep', () => {
      if (now - this.at.frame > FRAME - 2000 && now - this.born > 20e3) { this.at.frame = now; this.db.writeFrame(this.store); }
      if (now - this.at.events > 60e3) { this.at.events = now; this.db.writeEvents(this.store, this.seen); this.db.kvSet('awake', { day: this.used.day, s: this.used.s }); this.db.kvSet('names', [...this.store.entities.values()].filter((e) => e.props.layer).map((e) => e.label)); this.db.save(); for (const r of this.runners) r.checkStale(); }
      if (now - this.at.prune > 6 * 3600e3) { this.at.prune = now; this.db.prune(+(process.env.FRAME_HOURS ?? 48), +(process.env.EVENT_DAYS ?? 7)); }
    });
  }
  private safe(what: string, f: () => void) { try { f(); } catch (e) { console.error(what, String(e)); } }
  private pulse() {
    const now = Date.now();
    this.safe('pulse', () => { this.store.sweep(now); if (now - this.at.intel > 15e3) { this.at.intel = now; this.intel.tick(now); } this.store.flush(); if (now - this.at.clock > 15e3) { this.at.clock = now; this.send(`event: t\ndata: ${now}\n\n`); } });
  }

  private send(msg: string) { let z: Uint8Array | null = null, p: Uint8Array | null = null; for (const v of this.viewers) this.push(v, v.gz ? (z ??= pack(msg)) : (p ??= enc.encode(msg))); }
  private push(v: Viewer, b: Uint8Array) {
    // one who cannot keep up is let go; the page comes back to a fresh start
    try { if ((v.c.desiredSize ?? 0) < -1.5e6) { v.c.close(); this.viewers.delete(v); return; } v.c.enqueue(b); } catch { this.viewers.delete(v); }
  }
  private snapshot() { if (!this.snap) { this.store.flush(); const raw = JSON.stringify(this.store.snapshot()); this.snap = { raw, gz: pack(`retry: 3000\nevent: s\ndata: ${raw}\n\n`) }; } return this.snap; }
  private stream(req: Request) {
    const ip = req.headers.get('cf-connecting-ip') ?? '?'; let n = 0; for (const v of this.viewers) if (v.ip === ip) n++;
    if (this.viewers.size >= MAX || n >= PER_IP * 8) return this.json({ error: 'full' }, 429, 'no-store', { 'retry-after': '30' });
    const gz = /\bgzip\b/.test(String((req as any).cf?.clientAcceptEncoding ?? req.headers.get('accept-encoding') ?? '')); let me: Viewer;
    const body = new ReadableStream<Uint8Array>({
      start: (c) => { me = { c, gz, ip }; const s = this.snapshot(); if (gz) { c.enqueue(HEAD); c.enqueue(s.gz); } else c.enqueue(enc.encode(`retry: 3000\nevent: s\ndata: ${s.raw}\n\n`)); this.viewers.add(me); },
      cancel: () => { this.viewers.delete(me); },
    }, new ByteLengthQueuingStrategy({ highWaterMark: 65536 }));
    return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', ...(gz ? { 'content-encoding': 'gzip' } : {}) }, ...(gz ? { encodeBody: 'manual' as const } : {}) });
  }
  private json(o: unknown, status = 200, cache = 'no-store', h: Record<string, string> = {}) { return new Response(typeof o === 'string' ? o : JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': cache, 'x-content-type-options': 'nosniff', ...h } }); }

  async fetch(req: Request): Promise<Response> {
    const u = new URL(req.url), q = u.searchParams, num = (k: string, d: number) => { const v = q.get(k), n = Number(v); return v && Number.isFinite(n) ? n : d; }, db = this.db;
    const resting = () => this.json({ error: 'resting' }, 503, 'no-store', { 'retry-after': '600' });
    // should the heartbeat ever stop, the next visitor starts it again
    if (this.on && Date.now() - this.beatAt > 6 * BEAT) { this.beatAt = Date.now(); await this.ctx.storage.setAlarm(Date.now()); }
    switch (u.pathname) {
      case '/api/stream': return (await this.wake()) ? this.stream(req) : resting();
      case '/api/tally': { if (req.method !== 'POST') return this.json({ error: 'post only' }, 405); const o = req.headers.get('origin'); if (o && new URL(o).host !== u.host) return this.json({ error: 'not from here' }, 403); if (Number(req.headers.get('content-length') ?? 0) > 4000) return this.json({ error: 'too long' }, 413); if (this.on && Date.now() - this.names.at > 60e3) this.names = { at: Date.now(), set: new Set([...this.store.entities.values()].filter((e) => e.props.layer).map((e) => e.label)) }; const took = this.tally.take(await req.text(), req.headers.get('cf-connecting-ip') ?? '?', (n) => this.names.set.has(n)); /* asleep, it writes the counts down itself a little later, in one go */ if (took && !this.on && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + 5000); return took ? new Response(null, { status: 204 }) : this.json({ error: 'no' }, 429); }
      case '/api/stats': return this.json({ today: this.tally.day(), live: this.viewers.size, days: this.tally.read() });
      case '/api/snapshot': if (!(await this.wake())) return resting(); return this.json(this.snapshot().raw);
      case '/api/health': { const hours = +(this.spent() / 3600).toFixed(2); if (!this.on) return this.json({ ok: true, asleep: true, awakeHours: hours, ofHours: AWAKE / 3600 }); const store = this.store, up = this.runners.filter((r) => r.health.state === 'ok').length; return this.json({ ok: up > 0, awakeHours: hours, ofHours: AWAKE / 3600, sources: { ok: up, total: this.runners.length }, entities: store.entities.size, events: store.events.size, viewers: this.viewers.size, uptimeS: Math.round((Date.now() - this.born) / 1000), rowsWritten: db.written, trouble: this.runners.filter((r) => r.health.error).map((r) => `${r.adapter.id}: ${r.health.error}`.slice(0, 160)) }); }
      case '/api/sources': { await this.load(); const store = this.store, past = new Map(db.health().map((h) => [h.id, h])); return this.json(this.registry.map((r) => { const h = store.health.get(r.id), p = past.get(r.id); return { ...r, health: h ?? null, lastSuccess: h?.lastSuccess ?? null, reliability: p && p.ok + p.fail ? p.ok / (p.ok + p.fail) : null }; }), 200, 'public, max-age=30'); }
      case '/api/near': { if (!this.on) return resting(); const store = this.store;
        const lat = num('lat', NaN), lon = num('lon', NaN), r = Math.min(num('r', 800), 5000); if (!Number.isFinite(lat) || !Number.isFinite(lon)) return this.json({ error: 'lat, lon required' }, 400);
        return this.json({ entities: store.entityIndex.near(lat, lon, r).slice(0, 60).map((x) => ({ ...x.v, d: Math.round(x.d) })), events: store.eventIndex.near(lat, lon, r).slice(0, 60).map((x) => ({ ...x.v, d: Math.round(x.d) })) });
      }
      case '/api/history/range': return this.json({ ...db.range(), density: db.density() }, 200, 'public, max-age=30');
      case '/api/history/block': { const b = num('b', NaN); if (!Number.isInteger(b) || b < 5e6 || b > 2e7) return this.json({ error: 'bad block' }, 400); return this.json(db.block(b), 200, (b + 1) * 300e3 < Date.now() - 40e3 ? 'public, max-age=86400' : 'public, max-age=20'); }
      case '/api/history/context': { const t = Math.floor(num('t', Date.now()) / 300e3) * 300e3; return this.json({ env: db.envAt(t), events: [], obs: db.obsBetween(t - 3600e3, t + 300e3) }, 200, 'public, max-age=60'); }
      case '/api/predictions': return this.json([]);
      case '/api/img': return this.image(q.get('u') ?? '');
    }
    return this.json({ error: 'not found' }, 404);
  }
  /** camera pictures: only those the live city itself points to */
  private async image(url: string) {
    if (!this.on) return this.json({ error: 'resting' }, 503);
    if (Date.now() - this.img.at > 15e3) { this.img = { at: Date.now(), set: new Set() }; for (const e of this.store.entities.values()) { if (typeof e.props.image === 'string') this.img.set.add(e.props.image); for (const v of (e.props.views as { image?: string }[] | undefined) ?? []) if (v.image) this.img.set.add(v.image); } }
    if (!url.startsWith('https://') || !this.img.set.has(url)) return this.json({ error: 'not allowed' }, 403);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'open-data-client/1.0' }, redirect: 'manual' }), type = r.headers.get('content-type') ?? '';
      if (!r.ok || !/^image\/(png|jpe?g|gif|webp)/.test(type)) return new Response(null, { status: 502 }); const b = await r.arrayBuffer(); if (b.byteLength > 6e6) return new Response(null, { status: 502 });
      return new Response(b, { headers: { 'content-type': type, 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff' } });
    } catch { return new Response(null, { status: 502 }); }
  }
}
