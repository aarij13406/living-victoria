import type { Live } from '../live/store.ts';
import { ICONS } from '../live/icons.ts';
import { layerOfEvent } from '../live/layers.ts';
import type { Entity } from '../../../shared/model.ts';
import { CITY } from '../../../shared/city.ts';
import { h, svg } from '../ui/dom.ts';
import { count } from './count.ts';

export interface Beat { id: string; t: number; icon: string; text: string; sub?: string; go?: string; hot?: number }
const KN = (v: number) => `${Math.round(v * 1.944)} knots`, name = (s: string) => (s.length > 34 ? s.slice(0, 32).trimEnd() + '…' : s);
/** What is happening in the city this minute, worked out from the live positions as they come in: nothing here is made up. */
export class Pulse {
  beats: Beat[] = []; el = h('section', { class: 'pulse', 'aria-label': 'Live now' }); private last = new Map<string, number>(); private pos = new Map<string, [number, number, number]>(); private list = h('ol'); private sum = h('p', { class: 'sum' }); private clock = h('time'); private open = innerWidth > 760; private first = true; private seen = new Set<string>();
  constructor(private live: Live, private xz: (e: Entity) => [number, number], private near: () => { id: string; name: string; x: number; z: number }[], private marks: { n: string; x: number; z: number }[], go: (id: string) => void, watch: () => void) {
    this.go = go; this.el.append(h('header', {}, h('button', { class: 'head', onclick: () => { this.open = !this.open; this.el.classList.toggle('shut', !this.open); } }, h('i'), h('b', {}, 'Live now'), this.clock), h('button', { class: 'watch', onclick: watch }, svg('M8 5l11 7-11 7z', 14), 'Watch')), this.sum, this.list); this.el.classList.toggle('shut', !this.open);
    setInterval(() => { this.clock.textContent = new Date(live.now()).toLocaleTimeString('en-CA', { timeZone: CITY.tz, hour: 'numeric', minute: '2-digit', second: '2-digit' }); }, 1000); setTimeout(() => this.scan(), 1500); setInterval(() => this.scan(), 4000);
  }
  private go: (id: string) => void;
  setMarks(m: { n: string; x: number; z: number }[]) { this.marks = m; }
  private say(key: string, every: number, b: Omit<Beat, 't'> & { t?: number }) { const now = this.live.now(); if (now - (this.last.get(key) ?? 0) < every) return; this.last.set(key, now); this.beats.unshift({ t: now, ...b }); if (this.beats.length > 60) this.beats.length = 60; }
  private scan() {
    const now = this.live.now(), E = [...this.live.entities.values()]; if (!E.length) return; const bus = E.filter((e) => e.kind === 'bus'), sea = E.filter((e) => e.kind === 'vessel' || e.kind === 'ferry'), air = E.filter((e) => e.kind === 'aircraft' || e.kind === 'helicopter'), B = this.near(); let moving = 0, sail = 0; const fresh: (() => void)[] = [];
    for (const e of [...bus, ...sea, ...air]) { const [x, z] = this.xz(e), q = this.pos.get(e.id), v = e.speed ?? (q && now > q[2] ? Math.hypot(x - q[0], z - q[1]) / ((now - q[2]) / 1000) : 0); this.pos.set(e.id, [x, z, now]); const p = e.props as any;
      if (e.kind === 'bus') { if (v > 0.8 || (q && Math.hypot(x - q[0], z - q[1]) > 3)) moving++; let b: { id?: string; name: string } | null = null, d = 75; for (const s of B) { const k = Math.hypot(s.x - x, s.z - z); if (k < d) { d = k; b = s; } } if (!b) { d = 90; for (const s of this.marks) { const k = Math.hypot(s.x - x, s.z - z); if (k < d) { d = k; b = { name: s.n }; } } } if (b) { const w = b; fresh.push(() => this.say(e.id + w.name, 9e5, { id: e.id, icon: ICONS.bus, text: `${p.route ? `Route ${e.label}` : 'A BC Transit bus'} is passing ${name(w.name)}`, sub: p.routeName && p.routeName !== e.label ? p.routeName : '', go: e.id, hot: w.id ? 2 : 1 })); } }
      else if (e.kind === 'vessel' || e.kind === 'ferry') { const k = e.speed ?? v; if (k > 1) { sail++; const on = this.seen.has(e.id); this.seen.add(e.id); if (!on || k > 4) this.say(e.id, on ? 6e5 : 0, { id: e.id, icon: ICONS.boat, text: on || this.first ? `${name(e.label)} is under way at ${KN(k)}` : `${name(e.label)} has set off`, sub: p.dest ? `Bound for ${p.dest}` : '', go: e.id, hot: Math.hypot(x, z) < 6000 ? 2 : 1 }); } else if (this.seen.delete(e.id)) this.say(e.id + 'stop', 0, { id: e.id, icon: ICONS.boat, text: `${name(e.label)} has stopped`, go: e.id, hot: 1 }); }
      else this.say(e.id, 6e5, { id: e.id, icon: ICONS.plane, text: `${e.label} is overhead${e.alt ? ` at ${Math.round(e.alt / 10) * 10} m` : ''}`, sub: p.typeName ?? '', go: e.id, hot: 3 }); }
    for (const f of fresh.sort(() => Math.random() - 0.5).slice(0, this.first ? 3 : 1)) f();
    for (const e of this.live.events.values()) { const l = layerOfEvent(e), at = Math.min(now, e.start ?? e.t); if (!l || (e.end && e.end < now) || e.severity < 1 || (e.start && e.start > now)) continue; if (!this.last.has('e' + e.id)) { this.last.set('e' + e.id, now); this.beats.push({ id: e.id, t: Math.max(at, e.t), icon: l.icon, text: e.title, sub: e.place && !e.title.includes(e.place) ? e.place : '', hot: 2 }); } }
    const W = E.filter((e) => e.kind === 'wildlife').sort((a, b) => b.t - a.t).slice(0, 2); for (const e of W) if (!this.last.has('w' + e.id)) { this.last.set('w' + e.id, now); this.beats.push({ id: e.id, t: e.t, icon: ICONS.bird ?? ICONS.star, text: `${e.label} seen`, sub: String((e.props as any).place ?? ''), go: e.id, hot: 1 }); }
    this.sum.replaceChildren(...([[moving || bus.length, moving ? 'buses moving' : 'buses out'], [sail, 'boats under way'], [air.length, 'aircraft']] as [number, string][]).filter(([n]) => n).map(([n, s]) => h('span', {}, h('b', {}, String(n)), s))); this.first = false; this.draw();
  }
  private draw() {
    const now = this.live.now(), ago = (t: number) => { const s = Math.max(0, (now - t) / 1000); return s < 50 ? 'now' : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`; }; this.beats.sort((a, b) => b.t - a.t);
    const L = [...this.beats.filter((b) => now - b.t < 6e5).slice(0, 5), ...this.beats.filter((b) => now - b.t >= 6e5).slice(0, 3)].slice(0, 6), key = (b: Beat) => b.id + b.text, old = new Map([...this.list.children].map((c) => [(c as any).k, c]));
    const N = L.map((b) => { const o = old.get(key(b)) as HTMLElement | undefined; if (o) { o.querySelector('em')!.textContent = ago(b.t); return o; } const li = h('li', {}, h('button', { onclick: () => { if (b.go) { count('now'); this.go(b.go); } } }, svg(ICONS[b.icon] ?? b.icon, 16), h('span', {}, b.text, b.sub ? h('small', {}, b.sub) : null), h('em', {}, ago(b.t)))); (li as any).k = key(b); li.className = 'new'; setTimeout(() => (li.className = ''), 700); return li; });
    for (const c of [...this.list.children]) if (!N.includes(c as any)) c.remove(); N.forEach((n, i) => { if (this.list.children[i] !== n) this.list.insertBefore(n, this.list.children[i] ?? null); });
  }
}
