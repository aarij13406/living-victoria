/**
 * How many people come and what they do here: sums only. No cookies, no addresses, no record of any one visitor is kept.
 * Counts gather in memory and are written every two minutes, to stay inside the free plan's daily rows.
 */
const WHAT = /^(visit|person|new|active|now|list|open|site|ride-bus|ride-ship|ride-plane|seat|walk|free|seaplane|found|watch|tour|flat|from|on|secs|share)$/, FROM = new Set(['linkedin', 'uvec', 'google', 'instagram', 'facebook', 'x', 'living world', 'other site', 'direct']), ON = new Set(['computer', 'phone']);
export class Tally {
  private hold = new Map<string, number>(); private wrote = Date.now(); private hits = new Map<string, number>(); private hitAt = 0;
  constructor(private sql: SqlStorage | null, private tz: string) { sql?.exec('create table if not exists tally(day text, k text, n integer, primary key(day, k)) without rowid'); }
  day(t = Date.now()) { return new Intl.DateTimeFormat('en-CA', { timeZone: this.tz, dateStyle: 'short' }).format(t); }
  private hour() { return new Intl.DateTimeFormat('en-GB', { timeZone: this.tz, hour: '2-digit', hourCycle: 'h23' }).format(Date.now()); }
  private add(k: string, n: number) { const q = this.day() + '|' + k; this.hold.set(q, (this.hold.get(q) ?? 0) + n); }
  /** one batch from one page. `known` says whether a name is a place on this map: nothing else is written down as a name */
  take(body: string, ip: string, known: (name: string) => boolean): boolean {
    const now = Date.now(); if (now - this.hitAt > 60e3) { this.hitAt = now; this.hits.clear(); } const h = (this.hits.get(ip) ?? 0) + 1; this.hits.set(ip, h); if (h > 40 || body.length > 4000) return false; let L: unknown; try { L = JSON.parse(body); } catch { return false; } if (!Array.isArray(L)) return false;
    for (const e of L.slice(0, 60)) { if (!Array.isArray(e)) continue; const [w, d, n] = e as [string, string?, number?]; if (typeof w !== 'string' || !WHAT.test(w)) continue; if (w === 'secs') { this.add('secs', Math.max(0, Math.min(120, Math.round(Number(n) || 0)))); continue; } if (w === 'from') { if (FROM.has(String(d))) this.add('from:' + d, 1); continue; } if (w === 'on') { if (ON.has(String(d))) this.add('on:' + d, 1); continue; } this.add(w, 1); if (w === 'visit') this.add('hour:' + this.hour(), 1); if ((w === 'open' || w === 'site') && typeof d === 'string' && d.length < 80 && known(d)) this.add(`${w}:${d}`, 1); }
    return true;
  }
  save(force = false) { if (!this.hold.size || (!force && Date.now() - this.wrote < 120e3)) return; this.wrote = Date.now(); for (const [q, n] of this.hold) { const i = q.indexOf('|'); this.sql!.exec('insert into tally values(?,?,?) on conflict(day,k) do update set n=n+excluded.n', q.slice(0, i), q.slice(i + 1), n); } this.hold.clear(); }
  /** hands over what has gathered, for whoever writes it down elsewhere */
  drain(): [string, string, number][] { const l = [...this.hold].map(([q, n]) => { const i = q.indexOf('|'); return [q.slice(0, i), q.slice(i + 1), n] as [string, string, number]; }); this.hold.clear(); return l; }
  read() { const days: Record<string, Record<string, number>> = {}; for (const r of this.sql!.exec('select day,k,n from tally order by day desc limit 40000').toArray() as { day: string; k: string; n: number }[]) (days[r.day] ??= {})[r.k] = r.n; for (const [q, n] of this.hold) { const i = q.indexOf('|'), d = (days[q.slice(0, i)] ??= {}), k = q.slice(i + 1); d[k] = (d[k] ?? 0) + n; } return days; }
}

/**
 * The counts in the free plan's database, which is not charged by the hour as the hub is: they go on when the hub rests or its
 * allowance is spent. One small write for each batch a page sends (about once a minute).
 */
export class Counts {
  private t: Tally; private ready: Promise<unknown> | null = null; private names = { at: 0, set: new Set<string>() };
  constructor(tz: string, private list: () => Promise<string[]>) { this.t = new Tally(null, tz); }
  private open(db: D1Database) { return (this.ready ??= db.batch([db.prepare('create table if not exists tally(day text, k text, n integer, primary key(day, k)) without rowid'), db.prepare('create table if not exists pulse(m integer primary key, n integer)')]).catch((e) => { this.ready = null; throw e; })); }
  async take(db: D1Database, body: string, ip: string) {
    await this.open(db); const now = Date.now(); if (now - this.names.at > 3600e3) { this.names.at = now; try { this.names.set = new Set(await this.list()); } catch { this.names.at = now - 3540e3; /* tried again in a minute */ } }
    if (!this.t.take(body, ip, (n) => this.names.set.has(n))) return false; const L = this.t.drain(), m = Math.floor(now / 60e3);
    await db.batch([...L.map((r) => db.prepare('insert into tally values(?,?,?) on conflict(day,k) do update set n=n+excluded.n').bind(...r)), db.prepare('insert into pulse values(?,1) on conflict(m) do update set n=n+1').bind(m), ...(m % 30 ? [] : [db.prepare('delete from pulse where m<?').bind(m - 60)])]); return true;
  }
  async read(db: D1Database) {
    await this.open(db); const m = Math.floor(Date.now() / 60e3), [a, b] = await db.batch<any>([db.prepare('select day,k,n from tally order by day desc limit 20000'), db.prepare('select max(n) n from pulse where m>=?').bind(m - 1)]);
    const days: Record<string, Record<string, number>> = {}; for (const r of a.results) (days[r.day] ??= {})[r.k] = r.n; return { today: this.t.day(), live: b.results[0]?.n ?? 0, days };
  }
}
