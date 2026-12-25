import { gunzipSync, gzipSync } from 'node:zlib';
import { MOVING, type Observation, type SourceHealth } from '../shared/model.ts';
import type { Store } from '../server/src/core/store.ts';
import type { FrameRow } from '../server/src/core/db.ts';

/**
 * server/src/core/db.ts for a Durable Object's own SQLite. The free plan allows 100,000 rows written a day, so what the server
 * writes at once is held here and written now and then: a restart loses a few minutes of a cache, never the replay.
 */
const HOLD = 10 * 60e3, SEEN = 20 * 60e3;
export class CfDb {
  private kv = new Map<string, { v: unknown; exp: number | null; dirty: boolean; at: number }>();
  private tally = new Map<string, any>(); private seenAt = 0; written = 0;
  constructor(private sql: SqlStorage) {
    sql.exec(`
      create table if not exists frames(t integer primary key, n integer, body blob);
      create table if not exists events(id text primary key, first_seen integer, last_seen integer, body text) without rowid;
      create table if not exists env(key text, t integer, body text, primary key(key, t)) without rowid;
      create table if not exists obs(id text, t integer, body text, primary key(id, t)) without rowid;
      create table if not exists kv(k text primary key, v text, exp integer) without rowid;`);
  }
  private run(q: string, ...a: unknown[]) { const c = this.sql.exec(q, ...(a as SqlStorageValue[])); c.toArray(); this.written += c.rowsWritten; }
  private all<T = any>(q: string, ...a: unknown[]) { return this.sql.exec(q, ...(a as SqlStorageValue[])).toArray() as T[]; }

  writeFrame(store: Store, t = Date.now()) {
    const rows: FrameRow[] = [];
    for (const e of store.entities.values()) if (MOVING.has(e.kind) && t - e.t < 15 * 60e3)
      rows.push([e.id, e.kind, +e.lat.toFixed(5), +e.lon.toFixed(5), Math.round(e.alt ?? 0), Math.round(e.heading ?? -1), +(e.speed ?? 0).toFixed(1), e.label, String(e.props.color ?? '')]);
    if (rows.length) { const b = gzipSync(JSON.stringify(rows), { level: 6 }); this.run('insert or replace into frames values(?,?,?)', Math.round(t / 1000), rows.length, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
    return rows.length;
  }
  /** the frames of one five-minute block, oldest first, as the page wants them */
  block(b: number, n = 24) { return '[' + this.all<{ t: number; body: ArrayBuffer }>('select t, body from frames where t >= ? and t < ? order by t limit ?', b * 300, b * 300 + 300, n).map((x) => `{"t":${x.t * 1000},"rows":${gunzipSync(new Uint8Array(x.body)).toString()}}`).join(',') + ']'; }
  range() { const [r] = this.all('select min(t) a, max(t) b, count(*) n from frames'); return { from: (r?.a ?? 0) * 1000, to: (r?.b ?? 0) * 1000, frames: r?.n ?? 0 }; }
  density(buckets = 96) { const { from, to } = this.range(); if (!to) return []; const w = Math.max(1, Math.ceil((to - from) / 1000 / buckets)); return this.all('select (t/?)*? as t, cast(avg(n) as int) as n from frames group by 1 order by 1', w, w); }
  writeEvents(store: Store, seen: Map<string, string>) {
    const now = Date.now(), touch = now - this.seenAt > SEEN; if (touch) this.seenAt = now;
    for (const e of store.events.values()) {
      const body = JSON.stringify(e);
      if (seen.get(e.id) !== body) { seen.set(e.id, body); this.run('insert into events values(?,?,?,?) on conflict(id) do update set last_seen=excluded.last_seen, body=excluded.body', e.id, now, now, body); }
      else if (touch) this.run('update events set last_seen=? where id=?', now, e.id);
    }
    for (const id of seen.keys()) if (!store.events.has(id)) seen.delete(id);
    // what shapes the scene, at most once in ten minutes for each: enough to replay the light, the weather and the tide
    for (const r of store.envs.values()) { const k = 'env:' + r.key, last = this.tally.get(k); if (last && (last.t === r.t || now - last.at < HOLD)) continue; this.tally.set(k, { t: r.t, at: now }); this.run('insert or ignore into env values(?,?,?)', r.key, r.t, JSON.stringify(r)); }
  }
  envAt(t: number) { return this.all('select e.body from env e join (select key, max(t) t from env where t <= ? group by key) m on e.key=m.key and e.t=m.t', t).map((r) => JSON.parse(r.body)); }
  writeObs(o: Observation) { this.run('insert or replace into obs values(?,?,?)', o.id, o.t, JSON.stringify(o)); }
  obsBetween(a: number, b: number) { return this.all('select body from obs where t between ? and ? order by t desc limit 300', a, b).map((r) => JSON.parse(r.body)); }

  kvGet(k: string): any {
    let h = this.kv.get(k); if (!h) { const [r] = this.all('select v, exp from kv where k=?', k); if (!r) return undefined; h = { v: JSON.parse(r.v), exp: r.exp, dirty: false, at: Date.now() }; }
    return h.exp && h.exp < Date.now() ? undefined : h.v;
  }
  kvSet(k: string, v: unknown, ttl?: number) { const h = this.kv.get(k); this.kv.set(k, { v: v ?? null, exp: ttl ? Date.now() + ttl : null, dirty: true, at: h?.at ?? 0 }); }
  /** write what has waited long enough; everything when `force` */
  save(force = false) {
    const now = Date.now();
    for (const [k, h] of this.kv) { if (!h.dirty || (!force && now - h.at < HOLD)) continue; const s = JSON.stringify(h.v); h.dirty = false; h.at = now; if (s.length < 1.9e6) this.run('insert or replace into kv values(?,?,?)', k, s, h.exp); }
    // small caches need not stay in memory once written
    if (this.kv.size > 300) for (const [k, h] of this.kv) if (!h.dirty) this.kv.delete(k);
  }
  writeHealth(h: SourceHealth, ok: boolean) { const p = this.tally.get(h.id) ?? { id: h.id, ok: 0, fail: 0 }; p[ok ? 'ok' : 'fail']++; if (h.lastSuccess) p.last_success = h.lastSuccess; this.tally.set(h.id, p); }
  health() { return [...this.tally.values()].filter((x) => x.id); }
  prune(frameHours: number, eventDays: number) {
    const now = Date.now(), old = now - eventDays * 864e5; this.run('delete from frames where t < ?', Math.floor((now - frameHours * 3600e3) / 1000)); this.run('delete from events where last_seen < ?', old);
    this.run('delete from env where t < ?', old); this.run('delete from obs where t < ?', old); this.run('delete from kv where exp is not null and exp < ?', now);
  }
}
