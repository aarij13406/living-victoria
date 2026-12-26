import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { ICONS } from '../live/icons.ts';
import { MODELS, } from '../live/models.ts';
import type { Fleet, Track } from '../live/fleet.ts';
import type { Live } from '../live/store.ts';
import type { App } from '../ui/app.ts';
import { h, svg } from '../ui/dom.ts';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { Cars } from './cars.ts';
import { count } from './count.ts';

export type Way = 'ride' | 'walk' | 'free';
const P = { walk: 'M13 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM10 21l2-6 3 3v3M12 15l-1-4 2-4 3 3 3 1M11 7l-3 2-1 3', free: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3', eye: 'M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', next: 'M6 5l9 7-9 7M18 5v14', x: 'M6 6l12 12M18 6L6 18' };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), short = (d: number) => ((d % 360) + 540) % 360 - 180, RAD = Math.PI / 180;
/** Whatever steers a machine of its own (the seaplane) and lends it to the camera. */
export interface Craft { pos: THREE.Vector3; hd: number; bank: number; pitch: number; back: number; up: number; eye: [number, number]; step: (dt: number) => void }

/**
 * Being there: on foot in any street, flying free, or aboard anything that moves, seen from behind or from the driver's seat.
 * The camera is a person's: a wide lens at eye height, held by the mouse, a finger or the keys.
 */
export class Roam {
  way: Way | null = null; first = false; id: string | null = null; craft: Craft | null = null; cars: Cars; private yaw = 0; private pitch = 0; private lookY = 0; private lookP = 0; private dist = 1; private x = 0; private y = 0; private z = 0; private hd = 0; private keys = new Set<string>(); private off: (() => void)[] = []; private stick: [number, number] = [0, 0]; private drag = false; private k = 1; private spd = 0; private pull = 1; private look = new THREE.Vector3(); private lift = 0;
  bar = h('div', { class: 'roam', hidden: true }); private cock = h('div', { class: 'cockpit', hidden: true }); private dof = 1; private near = h('b', {}, ''); private sub = h('span', {}, ''); private gauge = h('div', { class: 'gauge' }, h('b', {}, '0'), h('span', {}, 'km/h')); private tHud = 0; private seat = h('button', { class: 'seat', onclick: () => this.toggle() }); private pad = h('div', { class: 'pad', hidden: true }, h('i'));
  onEnd: (() => void) | null = null; builders: () => { id: string; name: string; x: number; z: number; sub: string }[] = () => [];
  constructor(private en: Engine, private live: Live, private fleet: Fleet, private app: App) {
    this.cars = new Cars(en, fleet); const ui = document.getElementById('ui')!;
    this.cock.innerHTML = '<svg viewBox="0 0 1600 900" preserveAspectRatio="none"><path d="M0 0H1600V46Q800 12 0 46Z"/><path d="M0 0H64L20 900H0Z"/><path d="M1600 0H1536L1580 900H1600Z"/><path class="dash" d="M0 900V806Q360 742 800 738T1600 806V900Z"/><path class="rim" d="M0 806Q360 742 800 738T1600 806"/></svg>'; this.cock.append(this.gauge); ui.append(this.cock, this.bar, this.pad);
    en.onFrame.push((dt) => { this.cars.on = !!this.way && en.rig.cam.position.y < 420; if (this.cars.on || this.was) { this.cars.density = 0.18 + 0.5 * U.uTraffic.value; this.cars.update(dt); } this.was = this.cars.on; });
  }
  private was = false; private live_ = false;
  // ---- starting and stopping
  private begin(w: Way) {
    this.fleet.aboard = null;
    if (!this.live_) { this.live_ = true; this.dof = this.en.post.dof; this.en.post.dof = 0; this.attach(); this.en.city.close(true); document.body.classList.add('roaming'); U.uTrafficOn.value = 0; }
    if (w !== 'ride') count(w, undefined, true); else if (!this.craft) { const k = this.fleet.tracks.get(this.id!)?.kind; count(k === 'bus' ? 'ride-bus' : k === 'vessel' || k === 'ferry' ? 'ride-ship' : 'ride-plane'); } if (w === 'ride' && this.first) count('seat');
    this.way = w; this.lookY = this.lookP = 0; this.dist = 1; this.pull = 1; this.lift = 0; this.keys.clear(); this.stick = [0, 0]; this.k = 0; this.en.rig.follow = null; this.app.here?.set(null); this.app.close(); this.en.rig.own = (dt) => this.step(Math.min(dt, 0.06)); this.bar.hidden = false; this.draw();
  }
  end(fly = true) {
    if (!this.way) return; const c = this.en.rig.cam.position, a = this.hd; this.way = null; this.live_ = false; this.id = null; this.fleet.aboard = null; this.craft = null; for (const f of this.off) f(); this.off = []; this.en.post.dof = this.dof; this.en.city.close(false); U.uTrafficOn.value = 1; this.bar.hidden = this.cock.hidden = this.pad.hidden = true; document.body.classList.remove('roaming', 'seated');
    this.en.rig.release(fly ? { x: c.x + Math.sin(a * RAD) * 120, z: c.z - Math.cos(a * RAD) * 120, dist: 1300, tilt: 30, az: a } : {}); this.onEnd?.();
  }
  walk(x: number, z: number, hd = this.en.rig.pose.az) { this.id = null; this.craft = null; const s = this.street(x, z); this.x = s.x; this.z = s.z; this.hd = s.hd == null ? hd : Math.abs(short(s.hd - hd)) > 90 ? s.hd + 180 : s.hd; this.yaw = this.hd; this.pitch = -1; this.y = Math.max(0, this.en.city.height(this.x, this.z)) + 1.75; this.first = true; this.begin('walk'); }
  free(x?: number, z?: number, y?: number) { const p = this.en.rig.pose, own = this.way, c = this.en.rig.cam.position; this.id = null; this.craft = null; if (x == null) { if (own) { this.x = c.x; this.z = c.z; this.y = c.y + 26; } else { const a = p.az * RAD; this.x = p.x - Math.sin(a) * 260; this.z = p.z + Math.cos(a) * 260; this.y = Math.max(0, this.en.city.height(this.x, this.z)) + 130; this.hd = this.yaw = p.az; } } else { this.x = x; this.z = z!; this.y = y ?? 130; } this.pitch = -16; this.first = true; this.begin('free'); }
  /** aboard something live; false when it is not there */
  ride(id: string, first = this.first && this.way === 'ride') { const t = this.fleet.tracks.get(id); if (!t) return false; this.craft = null; this.id = id; this.hd = t.hd; this.first = first; this.spd = this.moving(t); this.begin('ride'); return true; }
  board(c: Craft, first = false) { this.id = null; this.craft = c; this.hd = c.hd; this.first = first; this.begin('ride'); }
  toggle(v = !this.first) { if (this.way !== 'ride') return; this.first = v; if (v) count('seat'); this.lookY = this.lookP = 0; this.k = 0; this.draw(); }
  next(d = 1) { const t = this.id ? this.fleet.tracks.get(this.id) : null, kind = t?.kind ?? 'bus', L = this.list(kind); if (!L.length) return; const i = L.findIndex((x) => x.e.id === this.id); this.ride(L[(i + d + L.length) % L.length].e.id, this.first); }
  /** what there is to ride, the liveliest first */
  /** another bus at the same spot, as at a stop: not the one to show first */ private crowded(t: Track) { for (const o of this.fleet.tracks.values()) if (o !== t && o.kind === 'bus' && Math.abs(o.x - t.x) + Math.abs(o.z - t.z) < 45) return true; return false; }
  list(kind: string) { const sea = kind === 'vessel' || kind === 'ferry', air = kind === 'aircraft' || kind === 'helicopter'; return [...this.fleet.tracks.values()].filter((t) => (sea ? t.kind === 'vessel' || t.kind === 'ferry' : air ? t.kind === 'aircraft' || t.kind === 'helicopter' : t.kind === 'bus' && !!t.e.props.route && !!t.path) && this.fleet.show(t)).map((t) => ({ t, w: (sea || air ? Math.min(12, t.speed) * 900 + (t.speed > 1 ? 9000 : 0) : (t.path ? 4000 : 0) + (this.moving(t) > 2 ? 3000 : 0) - (this.crowded(t) ? 5000 : 0)) - Math.hypot(t.x + 100, t.z - 300) + (sea ? (Number(t.e.props.length) || 0) * 20 : 0) })).sort((a, b) => b.w - a.w).map((x) => x.t); }
  private moving(t: Track) { return t.kind === 'vessel' || t.kind === 'aircraft' || t.kind === 'helicopter' ? t.speed : t.path ? Math.abs(t.s1 - t.s0) / (t.T / 1000) : Math.hypot(t.x1 - t.x0, t.z1 - t.z0) / (t.T / 1000); }
  /** the nearest street, so that a walk never starts inside a wall */
  private street(x: number, z: number) { let b = { x, z, hd: undefined as number | undefined }, bd = 260; const o = { x: 0, y: 0, z: 0, tx: 0, tz: 0, u: 0 }; for (const l of Object.values(this.fleet.bus)) for (const p of l) { const [s, d] = p.project(x, z); if (d < bd) { bd = d; p.at(s, o); b = { x: o.x - o.tz * 6.5, z: o.z + o.tx * 6.5, hd: Math.atan2(o.tx, -o.tz) / RAD }; } } if (this.en.city.roof(b.x, b.z) > 0) { b.x += Math.cos((b.hd ?? 0) * RAD) * -6.5; b.z += Math.sin((b.hd ?? 0) * RAD) * -6.5; } return b; }

  // ---- the hands: mouse, wheel, keys, fingers
  private attach() {
    const el = this.en.canvas, on = (o: EventTarget, k: string, f: (e: any) => void, opt: any = true) => { o.addEventListener(k, f, opt); this.off.push(() => o.removeEventListener(k, f, opt)); }, eat = (e: Event) => { e.stopImmediatePropagation(); };
    const KEYS = /^(arrow(left|right|up|down)|[wasdqecnf ]|shift|escape)$/, typing = (e: KeyboardEvent) => !!(e.target as HTMLElement).closest?.('input,textarea');
    on(window, 'keydown', (e: KeyboardEvent) => { if (typing(e) || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase(); if (!KEYS.test(k)) return; if (k === 'escape') { eat(e); this.stop(); return; } if (this.craft && !/[c]/.test(k)) { if (k.startsWith('arrow') || k === ' ') e.preventDefault(); return; } eat(e); if (k.startsWith('arrow') || k === ' ') e.preventDefault(); if (!e.repeat) { if (k === 'c') this.toggle(); if (k === 'n') this.next(); if (k === 'f' && this.way === 'walk') this.free(); else if (k === 'f' && this.way === 'free') this.walk(this.x, this.z, this.yaw); } this.keys.add(k); });
    on(window, 'keyup', (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase())); on(window, 'blur', () => this.keys.clear());
    const F = new Map<number, { x: number; y: number; x0: number; y0: number; move: boolean }>(); let far = 0, pinch = 0;
    on(el, 'pointerdown', (e: PointerEvent) => { eat(e); el.setPointerCapture(e.pointerId); const move = e.pointerType === 'touch' && this.way !== 'ride' && e.clientX < innerWidth * 0.45; F.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, move }); far = 0; pinch = 0; this.drag = true; if (move) { this.pad.hidden = false; this.pad.style.transform = `translate(${e.clientX - 56}px,${e.clientY - 56}px)`; } });
    on(el, 'pointermove', (e: PointerEvent) => { const f = F.get(e.pointerId); if (!f) return; eat(e); const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; far += Math.abs(dx) + Math.abs(dy); if (f.move) { this.stick = [clamp((f.x - f.x0) / 52, -1, 1), clamp((f.y0 - f.y) / 52, -1, 1)]; (this.pad.firstChild as HTMLElement).style.transform = `translate(${this.stick[0] * 34}px,${-this.stick[1] * 34}px)`; return; }
      const two = [...F.values()].filter((q) => !q.move); if (two.length === 2) { const d = Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y); if (pinch) this.dist = clamp((this.dist * pinch) / d, 0.45, 6); pinch = d; return; }
      const k = e.pointerType === 'touch' ? 0.28 : 0.2; if (this.way === 'ride') { this.lookY -= dx * k; this.lookP = clamp(this.lookP + dy * k, this.first ? -50 : -20, this.first ? 50 : 62); } else { this.yaw += dx * k * -1; this.pitch = clamp(this.pitch + dy * k, -85, 80); } });
    const up = (e: PointerEvent) => { const f = F.get(e.pointerId); if (!f) return; F.delete(e.pointerId); eat(e); if (f.move) { this.stick = [0, 0]; this.pad.hidden = true; (this.pad.firstChild as HTMLElement).style.transform = ''; } if (!F.size) this.drag = false; (this.en.rig as any).moved = far > 6 ? 99 : 0; }; on(el, 'pointerup', up); on(el, 'pointercancel', up);
    on(el, 'wheel', (e: WheelEvent) => { e.preventDefault(); eat(e); const k = Math.exp(clamp(e.deltaY, -200, 200) * 0.0014); if (this.way === 'ride') { this.dist = clamp(this.dist * k, 0.45, 6); if (this.first && e.deltaY > 0) this.toggle(false); else if (!this.first && this.dist <= 0.46 && e.deltaY < 0) this.toggle(true); } else if (this.way === 'free') this.y = Math.max(2, this.y * k); }, { capture: true, passive: false });
  }
  /** what Escape and the cross do; the seaplane has its own way down */ stop: () => void = () => this.end();

  // ---- one frame
  private step(dt: number) {
    const rig = this.en.rig, cam = rig.cam, city = this.en.city, ground = (x: number, z: number) => Math.max(0, city.height(x, z)); this.k = Math.min(1, this.k + dt * 1.6); let fov = 62, az: number, pt: number, roll = 0, near = 0.6;
    if (this.way === 'ride') {
      const c = this.craft, t = c ? null : this.fleet.tracks.get(this.id!); if (c) c.step(dt); else if (!t) { this.app.say('It has left the map'); this.end(); return; }
      const len = c ? c.back : t!.kind === 'vessel' ? Math.max(8, Number(t!.e.props.length) || 20) : MODELS[t!.model].len, sea = !!t && (t.kind === 'vessel' || t.kind === 'ferry'), air = t && (t.kind === 'aircraft' || t.kind === 'helicopter'), px = c ? c.pos.x : t!.x, pz = c ? c.pos.z : t!.z, py = c ? c.pos.y : t!.y, hd = c ? c.hd : t!.hd; this.fleet.aboard = this.first && sea ? this.id : null; this.hd += short(hd - this.hd) * (1 - Math.exp(-dt * (this.first ? 5 : c ? 2.6 : 2.1))); const a = this.hd * RAD;
      if (!this.drag && !this.first) { /* the view swings back behind once the hand is off */ } if (!this.drag && this.first) { this.lookY *= Math.exp(-dt * 0.35); this.lookP *= Math.exp(-dt * 0.35); }
      const slope = c || sea || air ? 0 : Math.atan2(ground(px + Math.sin(a) * 9, pz - Math.cos(a) * 9) - ground(px - Math.sin(a) * 9, pz + Math.cos(a) * 9), 18) / RAD; this.lift += (slope - this.lift) * (1 - Math.exp(-dt * 3));
      if (this.first) { const [f, u] = c ? c.eye : sea ? [len * 0.5 + 1, Math.max(3, len * 0.12)] : air ? [len * 0.5 + 1.2, 3.4] : [len * 0.5 + 0.35, 2.55], bob = sea ? Math.sin(performance.now() / 900) * 0.6 : c ? 0 : Math.sin(performance.now() / 210) * Math.min(1, this.spd / 8) * 0.05; cam.position.set(px + Math.sin(a) * f, py + u, pz - Math.cos(a) * f); az = this.hd + this.lookY; pt = (c ? c.pitch * 0.7 - 7 : sea ? -3 + bob : air ? -8 : -3 + this.lift + bob) + this.lookP; roll = c ? c.bank * 0.85 : 0; fov = 68; near = 0.5; }
      else { const back = (c ? c.back * 3.1 : sea ? len * 1.25 + 26 : air ? len * 1.5 + 30 : 21) * this.dist, el = (c ? 13 : sea ? 17 : 15) + this.lookP; az = this.hd + this.lookY; const A = az * RAD, B = clamp(el, -4, 80) * RAD, ty = py + (c ? 1.5 : sea ? len * 0.12 : 2.6); let want = 1; for (let i = 1; i <= 28; i++) { const s = (i / 28) * back, qx = px - Math.sin(A) * Math.cos(B) * s, qz = pz + Math.cos(A) * Math.cos(B) * s, qy = ty + Math.sin(B) * s; const wx = Math.cos(A) * 1.5, wz = Math.sin(A) * 1.5; if (Math.max(city.roof(qx, qz) + 0.8, city.roof(qx + wx, qz + wz) + 0.8, city.roof(qx - wx, qz - wz) + 0.8, ground(qx, qz) + 1.2) > qy) { want = Math.max(0.3, (i - 2) / 28); break; } } this.pull += (want - this.pull) * (1 - Math.exp(-dt * (want < this.pull ? 9 : 1.4))); const s = back * this.pull;
        cam.position.set(px - Math.sin(A) * Math.cos(B) * s, Math.max(ty + Math.sin(B) * s + (1 - this.pull) * 3, ground(px, pz) + 1.4), pz + Math.cos(A) * Math.cos(B) * s); this.look.set(px + Math.sin(a) * len * 0.35, ty + (c ? 1.5 : len * 0.04), pz - Math.cos(a) * len * 0.35); const dx = this.look.x - cam.position.x, dz = this.look.z - cam.position.z; az = Math.atan2(dx, -dz) / RAD; pt = Math.atan2(this.look.y - cam.position.y, Math.hypot(dx, dz)) / RAD; fov = c ? 56 : 52; near = Math.min(4, s * 0.06 + 0.4); roll = c ? c.bank * 0.12 : 0; }
      this.x = px; this.z = pz; this.y = py; this.yaw = az; const v = c ? 0 : this.moving(t!); this.spd += (v - this.spd) * (1 - Math.exp(-dt * 1.2));
    } else {
      const K = (...k: string[]) => k.some((x) => this.keys.has(x)), walk = this.way === 'walk'; let f = (K('w', 'arrowup') ? 1 : 0) - (K('s', 'arrowdown') ? 1 : 0) + this.stick[1], r = (K('d') ? 1 : 0) - (K('a') ? 1 : 0) + this.stick[0]; this.yaw += ((K('arrowright') ? 1 : 0) - (K('arrowleft') ? 1 : 0)) * 78 * dt; const g = ground(this.x, this.z), top = walk ? (K('shift') ? 17 : 6.5) : (14 + Math.max(0, this.y - g) * 0.75) * (K('shift') ? 2.4 : 1), m = Math.hypot(f, r); if (m > 1) { f /= m; r /= m; }
      const want = Math.min(1, m) * top; this.spd += (want - this.spd) * (1 - Math.exp(-dt * 7)); if (m > 0.02) this.dirv = [f, r]; const a = this.yaw * RAD, n = Math.hypot(...this.dirv) || 1, sx = ((Math.sin(a) * this.dirv[0] + Math.cos(a) * this.dirv[1]) / n) * this.spd * dt, sz = ((-Math.cos(a) * this.dirv[0] + Math.sin(a) * this.dirv[1]) / n) * this.spd * dt;
      const X = [toX(CITY.bounds.west) + 300, toX(CITY.bounds.east) - 300, toZ(CITY.bounds.north) + 300, toZ(CITY.bounds.south) - 300], stuck = this.solid(this.x, this.z), ok = (x: number, z: number) => x > X[0] && x < X[1] && z > X[2] && z < X[3] && (!walk || stuck || !this.solid(x, z));
      const wall = (x: number, z: number) => ok(x + Math.sign(sx) * 0.7, z) && ok(x, z + Math.sign(sz) * 0.7) && ok(x, z); if (wall(this.x + sx, this.z + sz)) { this.x += sx; this.z += sz; } else if (wall(this.x + sx, this.z)) this.x += sx; else if (wall(this.x, this.z + sz)) this.z += sz; else this.spd *= 0.5;
      const G = ground(this.x, this.z); if (walk) { this.y += (G + 1.75 - this.y) * (1 - Math.exp(-dt * 10)); } else { const u = (K('e', ' ') ? 1 : 0) - (K('q') ? 1 : 0); this.y += (u * (10 + (this.y - G) * 0.6) + (m > 0.02 ? Math.sin(this.pitch * RAD) * this.spd * f * 0.6 : 0)) * dt; const lo = Math.max(G, city.roof(this.x, this.z)) + 3; if (this.y < lo) this.y += (lo - this.y) * (1 - Math.exp(-dt * 8)); this.y = Math.min(1600, this.y); }
      const bob = walk ? Math.sin(performance.now() / 125) * Math.min(1, this.spd / 6.5) * 0.035 : 0; cam.position.set(this.x, this.y + bob, this.z); az = this.yaw; pt = this.pitch; this.hd = this.yaw; near = walk ? 0.3 : 0.8; fov = walk ? 66 : 60;
    }
    if (innerHeight > innerWidth) fov += 12; const A = az * RAD, T = clamp(pt, -88, 88) * RAD; cam.up.set(0, 1, 0); this.look.set(cam.position.x + Math.sin(A) * Math.cos(T), cam.position.y + Math.sin(T), cam.position.z - Math.cos(A) * Math.cos(T)); cam.lookAt(this.look); if (roll) cam.rotateZ(-roll * RAD);
    cam.fov = fov; cam.near = near; cam.far = 16000; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); rig.at.copy(cam.position); rig.focus.set(cam.position.x + Math.sin(A) * 1100, 0, cam.position.z - Math.cos(A) * 1100); const h_ = Math.max(4, cam.position.y - ground(cam.position.x, cam.position.z)); this.en.city.aloft(h_); Object.assign(rig.pose, { x: cam.position.x + Math.sin(A) * 60, z: cam.position.z - Math.cos(A) * 60, dist: clamp(70 + h_ * 0.7, 70, 900), az, tilt: clamp(-pt, 5, 60) }); Object.assign(rig.goal, rig.pose);
    this.tHud -= dt; if (this.tHud <= 0) { this.tHud = 0.4; this.hud(); }
  }
  private dirv: [number, number] = [1, 0];
  private solid(x: number, z: number) { const c = this.en.city, g = Math.max(0, c.height(x, z)); return c.roof(x, z) > g + 2.2 || c.sea_(x, z); }

  // ---- what is written on the screen
  private names: [string, number, number][] = [];
  private hud() {
    if (!this.names.length) this.names = this.app.streets ?? []; let s = '', d = 150; for (const [n, x, z] of this.names) { const q = Math.abs(x - this.x) + Math.abs(z - this.z); if (q < d) { d = q; s = n; } } const B = this.builders().map((b) => ({ b, d: Math.hypot(b.x - this.x, b.z - this.z) })).filter((q) => q.d < 320).sort((a, b) => a.d - b.d)[0], t = this.id ? this.fleet.tracks.get(this.id) : null, p = (t?.e.props ?? {}) as any;
    const kmh = Math.round(this.spd * 3.6), title = this.craft ? 'Seaplane' : t ? (t.kind === 'bus' ? (p.route ? `Route ${t.e.label}` : 'BC Transit bus') : t.e.label)   : (d < 70 && s) || (this.way === 'walk' ? 'On foot' : 'Flying free');
    this.near.textContent = title; const where = t && s && t.kind !== 'aircraft' && t.kind !== 'helicopter' ? `near ${s}` : '', what = t ? (t.kind === 'bus' ? p.routeName && p.routeName !== t.e.label ? p.routeName : '' : p.dest ? `to ${p.dest}` : t.kind === 'aircraft' || t.kind === 'helicopter' ? [p.typeName, (t.e.alt ?? 0) > 30 ? `${(Math.round(t.e.alt! / 10) * 10).toLocaleString('en-CA')} m up` : 'on the ground'].filter(Boolean).join(' · ') : '') : ''; this.sub.textContent = [what, where, t ? (kmh > 1 ? `${kmh} km/h` : 'stopped') : this.way === 'free' ? `${Math.round(this.y)} m up` : '', B ? `${B.b.name} ${Math.max(10, Math.round(B.d / 10) * 10)} m away` : ''].filter(Boolean).join(' · ');
    (this.gauge.firstChild as HTMLElement).textContent = String(t && (t.kind === 'vessel' || t.kind === 'ferry') ? Math.round(this.spd * 1.944) : this.craft ? Math.round(this.y) : kmh); (this.gauge.lastChild as HTMLElement).textContent = t && (t.kind === 'vessel' || t.kind === 'ferry') ? 'knots' : this.craft ? 'm high' : 'km/h';
  }
  private draw() {
    const ride = this.way === 'ride', touch = matchMedia('(pointer: coarse)').matches, seated = ride && this.first; this.cock.hidden = !seated; document.body.classList.toggle('seated', seated); const bus = !this.id || this.fleet.tracks.get(this.id)?.kind === 'bus'; this.seat.replaceChildren(svg(P.eye, 17), h('span', {}, this.first ? 'Outside view' : this.craft ? 'Cockpit view' : bus ? 'Driver’s seat' : 'First person'));
    const go = (n: string, icon: string, on: boolean, f: () => void) => h('button', { class: on ? 'on' : '', onclick: f }, svg(icon, 17), h('span', {}, n)), kind = this.id ? this.fleet.tracks.get(this.id)?.kind ?? '' : '', any = (k: string) => { const l = this.list(k); if (l.length) this.ride(l[0].e.id, this.first && ride); else this.app.say('None on the map right now'); };
    this.bar.replaceChildren(h('div', { class: 'who' }, this.near, this.sub), this.craft ? h('div', { class: 'ways' }, this.seat, h('button', { class: 'out', onclick: () => this.stop() }, svg(P.x, 16), h('span', {}, 'Land'))) : h('div', { class: 'ways' }, go('Walk', P.walk, this.way === 'walk', () => this.walk(this.x, this.z, this.yaw)), go('Fly free', P.free, this.way === 'free', () => this.free()), go('Bus', ICONS.bus, kind === 'bus', () => any('bus')), go('Ship', ICONS.boat, kind === 'vessel' || kind === 'ferry', () => any('vessel')), this.list('aircraft').length ? go('Plane', ICONS.plane, kind === 'aircraft', () => any('aircraft')) : null, ride ? h('i') : null, ride ? this.seat : null, ride ? h('button', { onclick: () => this.next() }, svg(P.next, 16), h('span', {}, 'Next')) : null, h('i'), h('button', { class: 'out', onclick: () => this.stop() }, svg(P.x, 16), h('span', {}, 'Exit'))),
      h('p', { class: 'keys' }, touch ? (ride ? 'Drag to look around, pinch to move closer' : 'Left thumb moves, right thumb looks') : this.craft ? 'Arrow keys steer, climb and dive. Space for speed. C for the cockpit' : ride ? `Drag to look around. C for ${this.first ? 'the outside view' : bus ? 'the driver’s seat' : 'first person'}, N for the next one` : this.way === 'walk' ? 'W A S D or arrows to walk, drag to look, Shift to run, F to take off' : 'W A S D to fly, drag to look, E up, Q down, Shift for speed, F to land')); this.hud(); const k = this.bar.querySelector('.keys')!; setTimeout(() => k.classList.add('bye'), 9000);
  }
}
