/**
 * Where on the road a bus drives. The published routes run down the middle of a street; this finds the road surface the map draws
 * under them and works out how far to the right the driving lane is, in both directions, and which trees would stand in the way.
 *   CITY=victoria tsx tools/lanes.ts <city directory>   ->  lanes.json, trees.json beside the tiles
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../web/src/engine/codec.ts';

const C = process.argv[2] ?? 'web/public/city', STEP = 10, CELL = 25; if (!existsSync(C + '/shapes.json')) { console.log('lanes: no routes'); process.exit(0); }
const tile = (f: string) => { let b = readFileSync(f); if (b[0] === 0x1f) b = gunzipSync(b); return decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer).s; };
const files = (k: string) => readdirSync(`${C}/${k}`).filter((f) => /^-?\d+_-?\d+\.bin(\.gz)?$/.test(f)).map((f) => { const [x, y] = f.split('.')[0].split('_').map(Number); return { f: `${C}/${k}/${f}`, id: `${x}_${y}`, cx: x * 1000 + 500, cz: -(y * 1000 + 500) }; });
// ---- the carriageways
interface Seg { x: number; z: number; dx: number; dz: number; l: number; hw: number; n: number; one: boolean } const grid = new Map<number, Seg[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL); let segs = 0;
for (const t of files('g')) { const s = tile(t.f); for (const [P, A, I] of [['op', 'oa', 'oi'], ['p', 'a', 'i'], ['sp', 'sa', 'si']]) { const p = s[P], a = s[A], ix = s[I]; if (!p || !a || !ix) continue; const done = new Set<number>();
  for (let i = 0; i < ix.length; i += 3) { const v = Math.min(ix[i], ix[i + 1], ix[i + 2]); if (done.has(v)) continue; done.add(v); const m = a[v * 4]; if (m < 29 || m > 32) continue; const w = v + 2; if (w * 4 + 7 >= a.length || a[w * 4] !== m || a[v * 4 + 1] !== 0 || a[v * 4 + 5] !== 255 || a[w * 4 + 1] !== 0 || a[w * 4 + 5] !== 255) continue;
    const mid = (k: number) => [(p[k * 4] + p[k * 4 + 4]) / 32 + t.cx, (p[k * 4 + 2] + p[k * 4 + 6]) / 32 + t.cz], [x, z] = mid(v), [X, Z] = mid(w), l = Math.hypot(X - x, Z - z); if (l < 0.5 || l > 400) continue; const g: Seg = { x, z, dx: (X - x) / l, dz: (Z - z) / l, l, hw: a[v * 4 + 2] / 8, n: a[v * 4 + 3] & 15, one: (a[v * 4 + 3] & 16) > 0 }; segs++;
    const seen = new Set<number>(); for (let q = 0; ; q = Math.min(l, q + CELL / 2)) { const k = key(x + g.dx * q, z + g.dz * q); if (!seen.has(k)) { seen.add(k); let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(g); } if (q >= l) break; } } } }
/** how far right of (x, z), facing (tx, tz), the lane is; null off the road */
interface Spot { t: number; lo: number; hi: number }
function lane(x: number, z: number, tx: number, tz: number): Spot | null {
  let b: Seg | null = null, bd = 13, lat = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const g of grid.get(key(x + i * CELL, z + j * CELL)) ?? []) { const c = g.dx * tx + g.dz * tz; if (Math.abs(c) < 0.9) continue; const q = (x - g.x) * g.dx + (z - g.z) * g.dz; if (q < -3 || q > g.l + 3) continue; const cx = g.x + g.dx * q - x, cz = g.z + g.dz * q - z, d = Math.hypot(cx, cz); if (d < bd) { bd = d; b = g; lat = cx * -tz + cz * tx; } }
  if (!b) return null; const n = Math.max(1, b.n), lw = Math.max(2.4, (b.hw * 2 - 1.6) / n), t = !b.one && n < 2 ? b.hw * 0.46 : b.hw - 0.8 - lw / 2; const u = Math.max(b.one && n < 2 ? 0 : 1.5, Math.min(b.hw - 1.5, t)); return { t: lat + u, lo: lat + (b.one ? -b.hw + 1.5 : 1.2), hi: lat + Math.max(1.2, b.hw - 1.4) };
}
/** steady steering along the way, but never off the road for it */
const smooth = (v: (Spot | null)[]) => {
  const n = v.length, o = new Int8Array(n); let m: number[] = [], last = v.find((q) => q)?.t ?? 2.6; for (let i = 0; i < n; i++) { const w = v.slice(Math.max(0, i - 2), i + 3).filter((q): q is Spot => !!q).map((q) => q.t).sort((a, b) => a - b); last = w.length ? w[w.length >> 1] : last * 0.8 + 0.52; m.push(last); }
  const keep = (x: number, i: number) => { const q = v[i]; return q && q.lo <= q.hi ? Math.max(q.lo, Math.min(q.hi, x)) : x; };
  for (let k = 0; k < 6; k++) m = m.map((x, i) => keep((m[Math.max(0, i - 1)] + x * 2 + m[Math.min(n - 1, i + 1)]) / 4, i)); for (let i = 0; i < n; i++) o[i] = Math.round(Math.max(-12, Math.min(12, m[i])) * 10); return o;
};
const bus = JSON.parse(readFileSync(C + '/shapes.json', 'utf8')).bus as Record<string, number[][]>, out: Record<string, [string, string][]> = {}, L = new Map<number, [number, number][]>(); const chk = { n: 0, a: 0, b: 0, c: 0 }; let on = 0, all = 0; const b64 = (a: Int8Array) => Buffer.from(a.buffer, a.byteOffset, a.length).toString('base64');
for (const [r, paths] of Object.entries(bus)) out[r] = paths.map((q) => {
  const n = (q.length - 1) / 3, P: [number, number][] = []; for (let i = 0; i < n; i++) P.push([q[1 + i * 3], q[2 + i * 3]]); const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = S[n - 1], N = Math.ceil(len / STEP) + 1, F: (Spot | null)[] = [], R: (Spot | null)[] = [], X: [number, number, number, number][] = []; let k = 0;
  for (let i = 0; i < N; i++) { const s = Math.min(len, i * STEP); while (k < n - 2 && S[k + 1] < s) k++; const l = S[k + 1] - S[k] || 1, u = (s - S[k]) / l, tx = (P[k + 1][0] - P[k][0]) / l, tz = (P[k + 1][1] - P[k][1]) / l, x = P[k][0] + (P[k + 1][0] - P[k][0]) * u, z = P[k][1] + (P[k + 1][1] - P[k][1]) * u; X.push([x, z, tx, tz]); const f = lane(x, z, tx, tz); F.push(f); R.push(lane(x, z, -tx, -tz)); all++; if (f != null) on++; }
  const f = smooth(F), b = smooth(R); X.forEach(([x, z, tx, tz], i) => { const o = f[i] / 10, e = outside(x - tz * o, z + tx * o); chk.n++; if (e > 0.3) chk.a++; if (e > 1.5) { chk.b++; if (outside(x, z) < 0.3) chk.c++; } if (r === '72' && e > 1 && process.env.DEBUG) console.log(i, Math.round(x), Math.round(z), F[i]?.t.toFixed(1), o, e.toFixed(1)); }); X.forEach(([x, z, tx, tz], i) => { for (const [o, g] of [[f[i] / 10, 1], [b[i] / 10, -1]]) for (let e = 0; e < STEP; e += 3) { const a = x - tz * g * o + tx * e, c = z + tx * g * o + tz * e, h = key(a, c); let w = L.get(h); if (!w) L.set(h, (w = [])); w.push([a, c]); } }); return [b64(f), b64(b)] as [string, string];
});
// ---- proof: is the lane really on the road?
/** metres outside the nearest carriageway, 0 on it */
function outside(x: number, z: number): number { let b = 40; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const g of grid.get(key(x + i * CELL, z + j * CELL)) ?? []) { const q = Math.max(0, Math.min(g.l, (x - g.x) * g.dx + (z - g.z) * g.dz)), d = Math.hypot(g.x + g.dx * q - x, g.z + g.dz * q - z) - g.hw; if (d < b) b = d; } return Math.max(0, b); }
writeFileSync(C + '/lanes.json', JSON.stringify({ step: STEP, bus: out }));
// ---- trees that a bus would drive through: kept low enough to pass, or left out
const T: Record<string, number[]> = {}; let cut = 0, gone = 0, trees = 0;
if (existsSync(C + '/t')) for (const t of files('t')) { const v = tile(t.f).t as Int16Array | undefined; if (!v) continue; const o: number[] = []; for (let i = 0; i < v.length; i += 4) { trees++; const x = v[i] / 16 + t.cx, z = v[i + 2] / 16 + t.cz; let d = 9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [X, Z] of L.get(key(x + a * CELL, z + b * CELL)) ?? []) { const q = Math.hypot(X - x, Z - z); if (q < d) d = q; } const H = v[i + 3] / 10, h = Math.max(0, d - 1.75) / 0.42; if (d < 9 && H > h) { if (h < 3) { o.push(i / 4, 0); gone++; } else { o.push(i / 4, Math.round(h * 10)); cut++; } } } if (o.length) T[t.id] = o; }
writeFileSync(C + '/trees.json', JSON.stringify(T)); console.log('lanes:', JSON.stringify(chk)); console.log(`lanes: ${segs} road pieces; ${((on / all) * 100).toFixed(1)}% of ${Math.round((all * STEP) / 1000)} km of routes on a road; trees ${trees}, ${cut} lowered, ${gone} left out`);
