import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import type { Fleet, Path } from '../live/fleet.ts';
import { Batch, MODELS } from '../live/models.ts';

interface Car { p: Path; s: number; v: number; top: number; x: number; z: number; y: number; hx: number; hz: number; c: THREE.Color; seed: number; stuck: number; grow: number; dead: boolean; side: number }
interface Thing { x: number; z: number; hx: number; hz: number; v: number; half: number; car: Car | null }
const REACH = 430, CELL = 24, SPOT = 45;
/**
 * Traffic for the street-level views: simulated cars, driving in the lane along the streets that the buses use. Each one lives
 * until it is far away: it arrives out of sight, keeps its distance from the car or bus ahead, slows for corners, and gives way.
 */
export class Cars {
  on = false; density = 0.5; list: Car[] = []; private spots: Map<number, [Path, number][]> | null = null; private batch: Batch; private group = new THREE.Group(); private o = { x: 0, y: 0, z: 0, tx: 0, tz: 0, u: 0 }; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = ['#d9dbdc', '#f0f0ee', '#26292d', '#5c6167', '#8d9399', '#7c1c1a', '#1f3a63', '#33523f', '#b9a98c'].map((c) => new THREE.Color(c)); private grid = new Map<number, Thing[]>(); private cx = 1e9; private cz = 1e9; private was = false; private buses = new Map<string, [number, number, number]>();
  constructor(private en: Engine, private fleet: Fleet) { this.group.matrixAutoUpdate = false; en.scene.add(this.group); this.batch = new Batch(MODELS.car.geo, false, this.group, (o) => en.casters.push(o), 128); }
  private k(x: number, z: number, c: number) { return Math.floor(x / c) * 100003 + Math.floor(z / c); }
  private build() { const m = (this.spots = new Map()), o = this.o; for (const l of Object.values(this.fleet.bus)) for (const p of l) if (p.dir >= 0) for (let s = 20; s < p.len - 80; s += SPOT) { p.at(s, o); const k = this.k(o.x, o.z, 150); let c = m.get(k); if (!c) m.set(k, (c = [])); c.push([p, s]); } }
  private near(x: number, z: number, f: (t: Thing) => void) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.grid.get((i + a) * 100003 + j + b); if (l) for (const t of l) f(t); } }
  private put(t: Thing) { const k = this.k(t.x, t.z, CELL); let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(t); }
  private place(c: Car) { const o = c.p.drive(c.s, 1, this.o); c.x = o.x - o.tz * c.side; c.z = o.z + o.tx * c.side; c.hx = o.tx; c.hz = o.tz; c.y = o.y === -1 ? Math.max(0, this.en.city.height(o.x, o.z)) + 0.2 : o.y; }
  /** one more car somewhere on the streets around: out of sight, unless the view has only just opened */
  private arrive(px: number, pz: number, first: boolean) {
    const a = Math.random() * 6.283, d = first ? 25 + Math.sqrt(Math.random()) * (REACH - 40) : 250 + Math.random() * (REACH - 260), l = this.spots!.get(this.k(px + Math.sin(a) * d, pz + Math.cos(a) * d, 150)); if (!l) return; const [p, s] = l[Math.floor(Math.random() * l.length)], c: Car = { p, s: s + Math.random() * SPOT * 0.9, v: 9, top: 10 + Math.random() * 4, x: 0, z: 0, y: 0, hx: 0, hz: 1, c: this.C[Math.floor(Math.random() * this.C.length)], seed: Math.random(), stuck: 0, grow: first ? 1 : 0, dead: false, side: 0 }; this.place(c); const D = Math.hypot(c.x - px, c.z - pz); if (D > REACH - 10 || D < (first ? 16 : 150)) return;
    if (!first && D < 330) { this.V.set(c.x, c.y + 1, c.z); if (this.en.frustum.containsPoint(this.V)) return; } let free = true; this.near(c.x, c.z, (t) => { if (Math.hypot(t.x - c.x, t.z - c.z) < 11 + t.half) free = false; }); if (!free) return; this.list.push(c); this.put({ x: c.x, z: c.z, hx: c.hx, hz: c.hz, v: c.v, half: 2.2, car: c });
  }
  /** where one route ends, another carries on along the same street */
  private onward(c: Car) { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [p, s] of this.spots!.get(this.k(c.x + i * 60, c.z + j * 60, 150)) ?? []) { if (p === c.p || s > p.len - 120) continue; const o = p.at(s, this.o); if (Math.abs(o.x - c.x) > 60 || Math.abs(o.z - c.z) > 60) continue; const [q, d] = p.project(c.x, c.z); if (d > 6 || q > p.len - 80) continue; p.at(q, o); if (o.tx * c.hx + o.tz * c.hz < 0.8) continue; c.p = p; c.s = q; return true; } return false; }
  update(dt: number) {
    if (!this.on) { if (this.was) { this.list.length = 0; this.was = false; } this.batch.flush(); return; } if (!this.spots) { if (!Object.keys(this.fleet.bus).length) return; this.build(); } dt = Math.min(dt, 0.1);
    const q = this.en.rig.cam.position, px = q.x, pz = q.z, jump = !this.was || Math.hypot(px - this.cx, pz - this.cz) > 160; this.cx = px; this.cz = pz; this.was = true; if (jump) this.list.length = 0; this.grid.clear();
    for (const t of this.fleet.tracks.values()) if (t.kind === 'bus' && Math.abs(t.x - px) < REACH && Math.abs(t.z - pz) < REACH) { const a = (t.hd * Math.PI) / 180, b = this.buses.get(t.e.id), v = b && dt > 0 ? Math.min(25, Math.hypot(t.x - b[0], t.z - b[1]) / dt) * 0.2 + b[2] * 0.8 : 0; this.buses.set(t.e.id, [t.x, t.z, v]); this.put({ x: t.x, z: t.z, hx: Math.sin(a), hz: -Math.cos(a), v, half: 6.2, car: null }); }
    for (const c of this.list) this.put({ x: c.x, z: c.z, hx: c.hx, hz: c.hz, v: c.v, half: 2.2, car: c }); const want = Math.round(40 + 90 * this.density); for (let i = 0, n = jump ? want * 6 : 5; i < n && this.list.length < want; i++) this.arrive(px, pz, jump);
    for (const c of this.list) {
      const D = Math.hypot(c.x - px, c.z - pz); if (D > REACH + 40) { c.dead = true; continue; } let v = c.top; if (c.s > c.p.len - 30 && !this.onward(c)) { v = 0; if (c.s > c.p.len - 12 && D > 60) { this.V.set(c.x, c.y + 1, c.z); if (!this.en.frustum.containsPoint(this.V)) { c.dead = true; continue; } } } const o = c.p.at(Math.min(c.p.len, c.s + 16), this.o), bend = o.tx * c.hx + o.tz * c.hz; if (bend < 0.93) v = Math.min(v, bend < 0.6 ? 4.5 : 7); let push = 0, aside = false, room = 99; /* how fast there is room to go, whoever presses from behind */
      this.near(c.x, c.z, (t) => { if (t.car === c) return; const dx = t.x - c.x, dz = t.z - c.z, f = dx * c.hx + dz * c.hz, l = Math.abs(dz * c.hx - dx * c.hz), al = t.hx * c.hx + t.hz * c.hz, gap = Math.abs(f) - t.half - 2.2; if (al > 0.5) { if (l < 2.3 && f > 0 && gap < 6 + c.v * 1.8) { const r = Math.max(0, t.v + (gap - 3.5) * 0.7); v = Math.min(v, r); room = Math.min(room, gap < 1.2 ? Math.min(r, t.v * 0.8) : r); } else if (l < 5.5 && f <= 0 && !t.car && gap < 16 && t.v > 0.5) { push = Math.max(push, t.v + 1.5); if (gap < 9 && c.v < t.v + 1) aside = true; } else if (l < 5.5 && f > 0 && !t.car && gap < 4 && c.side > 0.5) aside = true; } else if (al > -0.6 && f > 0 && l < 4 + t.half * 0.5 && gap < 9 && c.stuck < 3.5) v = 0; });
      if (push) { if (room < push) aside = true; v = Math.max(v, Math.min(push, room)); } c.v += Math.max(-9 * dt, Math.min((push ? 6 : 2.6) * dt, v - c.v)); c.stuck = c.v < 0.6 ? c.stuck + dt : Math.max(0, c.stuck - dt * 0.7); c.side += Math.max(-1.2 * dt, Math.min(3.4 * dt, (aside ? 3.1 : 0) - c.side)); /* pulls over to let a bus by */ c.s = Math.min(c.p.len, c.s + c.v * dt); c.grow = Math.min(1, c.grow + dt); this.place(c);
      this.E.set(0, Math.atan2(-c.hx, -c.hz), 0); this.Q.setFromEuler(this.E); this.V.set(c.x, c.y, c.z); this.S.setScalar(Math.min(c.grow, Math.max(0, Math.min(1, (REACH + 40 - D) / 40)))); this.M.compose(this.V, this.Q, this.S); this.batch.add(this.M, c.c, c.seed, 0);
    }
    if (this.list.some((c) => c.dead)) this.list = this.list.filter((c) => !c.dead); this.batch.flush();
  }
}
