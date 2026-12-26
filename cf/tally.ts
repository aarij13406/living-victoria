/**
 * How many people come and what they do here: sums only. No cookies, no addresses, no record of any one visitor is kept.
 * Counts gather in memory and are written every two minutes, to stay inside the free plan's daily rows.
 */
const WHAT = /^(visit|person|new|active|now|list|open|site|ride-bus|ride-ship|ride-plane|seat|walk|free|seaplane|found|watch|tour|flat|from|on|secs|share)$/, FROM = new Set(['linkedin', 'uvec', 'google', 'instagram', 'facebook', 'x', 'living world', 'other site', 'direct']), ON = new Set(['computer', 'phone']);
export class Tally {
  private hold = new Map<string, number>(); private wrote = Date.now(); private hits = new Map<string, number>(); private hitAt = 0;
  constructor(private sql: SqlStorage, private tz: string) { sql.exec('create table if not exists tally(day text, k text, n integer, primary key(day, k)) without rowid'); }
  day(t = Date.now()) { return new Intl.DateTimeFormat('en-CA', { timeZone: this.tz, dateStyle: 'short' }).format(t); }
  private hour() { return new Intl.DateTimeFormat('en-GB', { timeZone: this.tz, hour: '2-digit', hourCycle: 'h23' }).format(Date.now()); }
  private add(k: string, n: number) { const q = this.day() + '|' + k; this.hold.set(q, (this.hold.get(q) ?? 0) + n); }
  /** one batch from one page. `known` says whether a name is a place on this map: nothing else is written down as a name */
  take(body: string, ip: string, known: (name: string) => boolean): boolean {
    const now = Date.now(); if (now - this.hitAt > 60e3) { this.hitAt = now; this.hits.clear(); } const h = (this.hits.get(ip) ?? 0) + 1; this.hits.set(ip, h); if (h > 40 || body.length > 4000) return false; let L: unknown; try { L = JSON.parse(body); } catch { return false; } if (!Array.isArray(L)) return false;
    for (const e of L.slice(0, 60)) { if (!Array.isArray(e)) continue; const [w, d, n] = e as [string, string?, number?]; if (typeof w !== 'string' || !WHAT.test(w)) continue; if (w === 'secs') { this.add('secs', Math.max(0, Math.min(120, Math.round(Number(n) || 0)))); continue; } if (w === 'from') { if (FROM.has(String(d))) this.add('from:' + d, 1); continue; } if (w === 'on') { if (ON.has(String(d))) this.add('on:' + d, 1); continue; } this.add(w, 1); if (w === 'visit') this.add('hour:' + this.hour(), 1); if ((w === 'open' || w === 'site') && typeof d === 'string' && d.length < 80 && known(d)) this.add(`${w}:${d}`, 1); }
    return true;
  }
  save(force = false) { if (!this.hold.size || (!force && Date.now() - this.wrote < 120e3)) return; this.wrote = Date.now(); for (const [q, n] of this.hold) { const i = q.indexOf('|'); this.sql.exec('insert into tally values(?,?,?) on conflict(day,k) do update set n=n+excluded.n', q.slice(0, i), q.slice(i + 1), n); } this.hold.clear(); }
  read() { const days: Record<string, Record<string, number>> = {}; for (const r of this.sql.exec('select day,k,n from tally order by day desc limit 40000').toArray() as { day: string; k: string; n: number }[]) (days[r.day] ??= {})[r.k] = r.n; for (const [q, n] of this.hold) { const i = q.indexOf('|'), d = (days[q.slice(0, i)] ??= {}), k = q.slice(i + 1); d[k] = (d[k] ?? 0) + n; } return days; }
}
