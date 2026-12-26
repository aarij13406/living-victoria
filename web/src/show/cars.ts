import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import type { Fleet, Path } from '../live/fleet.ts';
import { Batch, MODELS } from '../live/models.ts';

/** Traffic for the street-level views: simulated cars, keeping right along the streets that the buses use. */
export class Cars {
  on = false; density = 0.5; private runs: { p: Path; a: number; b: number; x: number; z: number; r: number }[] | null = null; private batch: Batch; private group = new THREE.Group(); private o = { x: 0, y: 0, z: 0, tx: 0, tz: 0, u: 0 }; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = ['#d9dbdc', '#f0f0ee', '#26292d', '#5c6167', '#8d9399', '#7c1c1a', '#1f3a63', '#33523f', '#b9a98c'].map((c) => new THREE.Color(c)); private t = 0;
  constructor(private en: Engine, private fleet: Fleet) { this.group.matrixAutoUpdate = false; en.scene.add(this.group); this.batch = new Batch(MODELS.car.geo, false, this.group, (o) => en.casters.push(o), 128); }
  /** the routes share streets: each stretch of street is kept once */
  private build() {
    const seen = new Set<number>(), R: NonNullable<Cars['runs']> = [], o = this.o; for (const l of Object.values(this.fleet.bus)) for (const p of l) { let a = -1; const end = (b: number) => { if (a >= 0 && b - a > 70) for (let s = a; s < b; s += 600) { const e = Math.min(b, s + 600); if (e - s < 50) break; p.at((s + e) / 2, o); R.push({ p, a: s, b: e, x: o.x, z: o.z, r: (e - s) / 2 + 60 }); } a = -1; };
      for (let s = 0; s < p.len; s += 12) { p.at(s, o); const cx = Math.round(o.x / 14), cz = Math.round(o.z / 14); let hit = false; const K: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = (cx + i) * 100003 + cz + j; if (seen.has(k) && !(a >= 0 && s - a < 40)) hit = true; if (!i && !j) K.push(k); } if (hit) end(s - 12); else if (a < 0) a = s; this.late.push(...K.map((k) => [k, s] as [number, number])); while (this.late.length && this.late[0][1] < s - 60) seen.add(this.late.shift()![0]); }
      end(p.len); for (const [k] of this.late) seen.add(k); this.late.length = 0; } this.runs = R;
  }
  private late: [number, number][] = [];
  update(dt: number) {
    this.t += dt; if (!this.on) { this.batch.flush(); return; } if (!this.runs) { if (!Object.keys(this.fleet.bus).length) return; this.build(); }
    const c = this.en.rig.cam.position, o = this.o, city = this.en.city, h = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }; let n = 0; const B: number[] = []; for (const t of this.fleet.tracks.values()) if (t.kind === 'bus' && Math.hypot(t.x - c.x, t.z - c.z) < 540) B.push(t.x, t.z);
    for (const [i, r] of this.runs!.entries()) { if (Math.hypot(r.x - c.x, r.z - c.z) > r.r + 520) continue; const L = r.b - r.a, gap = 46, N = Math.floor(L / gap);
      for (const dir of [1, -1]) for (let k = 0; k < N && n < 420; k++) { const id = i * 37 + k * 5 + dir; if (h(id) > this.density) continue; const s = (((k * gap + h(id + 0.7) * 20 + this.t * (9.5 + h(i) * 2)) % L) + L) % L; r.p.at(dir > 0 ? r.a + s : r.b - s, o); const x = o.x - o.tz * dir * 2.6, z = o.z + o.tx * dir * 2.6, d = Math.hypot(x - c.x, z - c.z); if (d > 520 || d < 5) continue;
        let gapB = 99; for (let q = 0; q < B.length; q += 2) gapB = Math.min(gapB, Math.hypot(B[q] - x, B[q + 1] - z)); if (gapB < 9) continue; const y = o.y === -1 ? city.height(x, z) + 0.2 : o.y, f = Math.min(1, s / 12, (L - s) / 12, (gapB - 9) / 5); this.E.set(0, Math.atan2(-o.tx * dir, -o.tz * dir), 0); this.Q.setFromEuler(this.E); this.V.set(x, y, z); this.S.setScalar(f); this.M.compose(this.V, this.Q, this.S); this.batch.add(this.M, this.C[Math.floor(h(id + 0.9) * this.C.length)], h(id), 0); n++; } }
    this.batch.flush();
  }
}
