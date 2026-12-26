import type { Engine } from '../engine/engine.ts';
import type { Live } from '../live/store.ts';
import type { Fleet } from '../live/fleet.ts';
import type { App } from '../ui/app.ts';
import type { Entity } from '../../../shared/model.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { h, safeUrl, svg } from '../ui/dom.ts';
import type { Roam } from './roam.ts';
import { count } from './count.ts';

/** "Watch": the camera goes by itself from one live thing to the next, and says what it is looking at. */
export class Director {
  on = false; private i = 0; private at = 0; private timer: ReturnType<typeof setInterval> | 0 = 0; private used = new Set<string>(); private bar = h('div', { class: 'direct', hidden: true }); private b = h('b'); private s = h('span'); private pic = h('img', { alt: '', hidden: true }) as HTMLImageElement; private prog = h('i');
  constructor(private en: Engine, private live: Live, private fleet: Fleet, private app: App, private roam: Roam) {
    this.bar.append(this.pic, h('div', { class: 'cap' }, h('p', {}, h('u'), 'Watching live'), this.b, this.s, this.prog), h('div', { class: 'btns' }, h('button', { onclick: () => this.next() }, 'Next'), h('button', { class: 'pri', onclick: () => this.hold() }, 'Stay here'), h('button', { 'aria-label': 'Stop watching', onclick: () => this.stop() }, svg('M6 6l12 12M18 6L6 18', 15)))); document.getElementById('ui')!.append(this.bar);
    en.canvas.addEventListener('pointerdown', () => { if (this.on) this.hold(); }, true); addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.on) { e.stopImmediatePropagation(); this.stop(); } }, true);
  }
  start() { if (this.on) return; count('watch'); this.on = true; this.i = 0; this.app.close(); this.app.select(null); document.body.classList.add('watching'); this.bar.hidden = false; this.next(); this.timer = setInterval(() => { const k = (performance.now() - this.at) / 15000; this.prog.style.transform = `scaleX(${Math.min(1, k)})`; if (k >= 1) this.next(); }, 200); }
  /** leaves the camera where it is, in the visitor's hands */
  hold() { if (!this.on) return; this.on = false; clearInterval(this.timer as any); this.bar.hidden = true; document.body.classList.remove('watching'); this.en.rig.drift = 0; }
  stop() { this.hold(); if (this.roam.way) this.roam.end(); }
  private say(b: string, s: string, img?: string | null) { this.b.textContent = b; this.s.textContent = s; this.pic.hidden = !img; if (img) this.pic.src = '/api/img?u=' + encodeURIComponent(img) + '&t=' + Math.floor(Date.now() / 60000); }
  private pick<T extends { id: string }>(L: T[]): T | null { let c = L.filter((e) => !this.used.has(e.id)); if (!c.length) { for (const e of L) this.used.delete(e.id); c = L; } const e = c[Math.floor(Math.random() * Math.min(c.length, 6))]; if (e) this.used.add(e.id); return e ?? null; }
  /** one thing, close up */
  show(id: string) { const e = this.live.entities.get(id); if (!e) return; if (this.fleet.tracks.has(id)) { this.app.select(null); this.roam.ride(id, false); return; } if (this.roam.way) this.roam.end(false); this.app.select({ t: 'entity', id }); this.app.goThere(); }
  private still(e: Entity, dist: number) { if (this.roam.way) this.roam.end(false); const r = this.en.rig; r.flyTo({ x: toX(e.lon), z: toZ(e.lat), dist, tilt: 30, az: r.pose.az + 50 }, 3); setTimeout(() => { if (this.on) r.drift = 3.2; }, 3100); this.app.here?.set({ id: 'dir' + e.id, name: e.label, color: '#e9c98c', x: toX(e.lon), z: toZ(e.lat) }); }
  next() {
    if (!this.on) return; this.at = performance.now(); this.app.here?.set(null); const E = [...this.live.entities.values()], of = (l: string) => E.filter((e) => e.props.layer === l && Math.hypot(toX(e.lon), toZ(e.lat)) < 9000);
    for (let n = 0; n < 7; n++) { const k = ['bus', 'startup', 'ship', 'seat', 'company', 'camera', 'air'][this.i++ % 7];
      if (k === 'bus' || k === 'seat') { const t = this.pick(this.roam.list('bus').slice(0, 14).map((t) => ({ id: t.e.id, t })))?.t; if (!t) continue; const p = t.e.props as any; this.roam.ride(t.e.id, k === 'seat'); this.say(`Route ${t.e.label}${p.routeName && p.routeName !== t.e.label ? `, ${p.routeName}` : ''}`, k === 'seat' ? 'From the driver’s seat, where the bus is right now' : 'BC Transit, where it is right now'); return; }
      if (k === 'ship') { const t = this.pick(this.roam.list('vessel').filter((t) => t.speed > 0.8 || Number(t.e.props.length) > 40).slice(0, 10).map((t) => ({ id: t.e.id, t })))?.t; if (!t) continue; const p = t.e.props as any; this.roam.ride(t.e.id, false); this.say(t.e.label, [p.class ? `${p.class[0].toUpperCase()}${p.class.slice(1)} vessel` : 'On the water', p.dest ? `bound for ${p.dest}` : '', t.speed > 0.8 ? `${Math.round(t.speed * 1.944)} knots` : 'at rest'].filter(Boolean).join(', ')); return; }
      if (k === 'air') { const t = this.pick(this.roam.list('aircraft').slice(0, 8).map((t) => ({ id: t.e.id, t })))?.t; if (!t) continue; this.roam.ride(t.e.id, false); this.say(t.e.label, String((t.e.props as any).typeName ?? 'Overhead right now')); return; }
      if (k === 'camera') { const e = this.pick(E.filter((e) => e.kind === 'camera' && safeUrl((e.props as any).image) && Math.hypot(toX(e.lon), toZ(e.lat)) < 26000)); if (!e) continue; this.still(e, 1500); this.say(e.label, 'The road, seen by its camera a moment ago', safeUrl((e.props as any).image)); return; }
      const e = this.pick(of(k === 'startup' ? 'startups' : 'companies')); if (!e) continue; this.still(e, 760); this.say(e.label, String(e.props.about ?? e.props.sector ?? '')); return; }
  }
}
