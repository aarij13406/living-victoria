/** A little floatplane, as flat faces: x to the right, y up, forward is -z, metres. Drawn by the 3D city and by the picture map alike. */
export type Face = { p: number[][]; c: string };
const F: Face[] = [], q = (c: string, ...p: number[][]) => F.push({ p, c });
/** a box whose front (z0) and back (z1) ends may differ: half width, bottom, top */
function hull(z0: number, a: [number, number, number], z1: number, b: [number, number, number], x: number, side: string, top: string, under: string) {
  const [w, l, h] = a, [W, L, H] = b; q(top, [x - w, h, z0], [x + w, h, z0], [x + W, H, z1], [x - W, H, z1]); q(under, [x - w, l, z0], [x - W, L, z1], [x + W, L, z1], [x + w, l, z0]); q(side, [x - w, l, z0], [x - w, h, z0], [x - W, H, z1], [x - W, L, z1]); q(side, [x + w, l, z0], [x + W, L, z1], [x + W, H, z1], [x + w, h, z0]); q(side, [x - w, l, z0], [x + w, l, z0], [x + w, h, z0], [x - w, h, z0]); q(side, [x - W, L, z1], [x - W, H, z1], [x + W, H, z1], [x + W, L, z1]);
}
const gold = '#f2b33d', navy = '#1f3a5f', white = '#fbf8f0', glass = '#2b3d4d', grey = '#c9ced2';
for (const x of [-1.5, 1.5]) { hull(-4.6, [0.12, -1.15, -0.85], -3, [0.42, -1.7, -0.75], x, white, gold, grey); hull(-3, [0.42, -1.7, -0.75], 1, [0.42, -1.7, -0.75], x, white, gold, grey); hull(1, [0.42, -1.5, -0.75], 4, [0.2, -0.95, -0.7], x, white, gold, grey); hull(-2.2, [0.06, -0.8, 0.2], -1.9, [0.06, -0.8, 0.2], x * 0.72, grey, grey, grey); hull(1, [0.06, -0.8, 0.2], 1.3, [0.06, -0.8, 0.2], x * 0.72, grey, grey, grey); }
hull(-5.1, [0.42, 0.35, 1.05], -4.6, [0.62, 0.12, 1.3], 0, navy, navy, navy); hull(-4.6, [0.62, 0.12, 1.3], -3, [0.7, 0, 1.45], 0, gold, gold, navy); hull(-3, [0.7, 0, 1.45], -2.2, [0.72, 0, 2.1], 0, glass, glass, navy); hull(-2.2, [0.72, 0, 2.1], 1.4, [0.7, 0, 2.1], 0, white, white, navy); hull(-2, [0.74, 1.15, 1.8], 1, [0.72, 1.15, 1.8], 0, glass, white, white); hull(1.4, [0.7, 0, 2.1], 5.6, [0.16, 0.85, 1.35], 0, gold, gold, navy);
hull(-1.9, [7.2, 2.1, 2.34], -0.1, [7.2, 2.1, 2.2], 0, gold, white, grey); for (const s of [-1, 1]) q(gold, [s * 5.9, 2.36, -1.9], [s * 7.2, 2.36, -1.9], [s * 7.2, 2.24, -0.1], [s * 5.9, 2.24, -0.1]);
hull(4.4, [2.5, 1.2, 1.32], 5.6, [2.5, 1.2, 1.26], 0, white, white, grey); q(navy, [0, 1.3, 4], [0, 3.1, 5.2], [0, 3.1, 5.9], [0, 1.1, 5.7]);
export const PLANE = F, SPAN = 14.4;

/** Turns a point of the plane into the world: nose to `hd` (compass degrees), banked and pitched, `k` times life size. */
export function pose(hd: number, bank: number, pitch: number, k: number) {
  const a = (hd * Math.PI) / 180, b = (bank * Math.PI) / 180, t = (pitch * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), ct = Math.cos(t), st = Math.sin(t);
  return (p: number[]): [number, number, number] => { const x = p[0] * cb + (p[1] - 0.5) * sb, y = -p[0] * sb + (p[1] - 0.5) * cb, f = -p[2], F2 = f * ct - y * st, Y = f * st + y * ct; return [(x * ca + F2 * sa) * k, Y * k, (x * sa - F2 * ca) * k]; };
}

export interface Target { id: string; name: string; sub: string; x: number; z: number }
/** Flying: hold left or right to turn, or press where to go. Every place flown over is found. */
export class Flight {
  hd = 60; bank = 0; pitch = 0; found = new Set<string>(); private turn = 0; private lean = 0; private keys = new Set<string>(); private aim: number | null = null; private aimY = 0; private off: (() => void)[] = []; t = 0; fast = 0; /** in the 3D city it also climbs and dives: -1 to 1 */ free = false; climb = 0;
  constructor(public x: number, public z: number, public speed: number, private reach: number, public targets: Target[], private onFind: (t: Target) => void) {}
  attach(el: HTMLElement) {
    const on = (o: EventTarget, k: string, f: (e: any) => void) => { o.addEventListener(k, f, true); this.off.push(() => o.removeEventListener(k, f, true)); }, K = /^(arrow(left|right|up|down)|[adws ]|shift)$/;
    on(window, 'keydown', (e: KeyboardEvent) => { const k = e.key.toLowerCase(); if (K.test(k)) { e.preventDefault(); e.stopPropagation(); this.keys.add(k); } }); on(window, 'keyup', (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase())); on(window, 'blur', () => this.keys.clear());
    const set = (e: PointerEvent) => { const r = el.getBoundingClientRect(); this.aim = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.6)); const v = (0.5 - (e.clientY - r.top) / r.height) * 2.6; this.aimY = Math.abs(v) < 0.25 ? 0 : Math.max(-1, Math.min(1, v)); }; let down = false;
    on(el, 'pointerdown', (e: PointerEvent) => { down = true; set(e); e.stopPropagation(); }); on(el, 'pointermove', (e: PointerEvent) => { if (down) { set(e); e.stopPropagation(); } }); const up = () => { down = false; this.aim = null; this.aimY = 0; }; on(window, 'pointerup', up); on(window, 'pointercancel', up); on(el, 'wheel', (e: WheelEvent) => { e.preventDefault(); e.stopPropagation(); });
  }
  detach() { for (const f of this.off) f(); this.off = []; }
  /** the nearest place not yet found */
  next(): { t: Target; d: number; brg: number } | null { let b: Target | null = null, bd = Infinity; for (const t of this.targets) { if (this.found.has(t.id)) continue; const d = Math.hypot(t.x - this.x, t.z - this.z); if (d < bd) { bd = d; b = t; } } return b && { t: b, d: bd, brg: (Math.atan2(b.x - this.x, -(b.z - this.z)) * 180) / Math.PI }; }
  step(dt: number, inside: (x: number, z: number) => boolean) {
    const K = (...k: string[]) => k.some((x) => this.keys.has(x)), want = this.aim ?? (K('arrowright', 'd') ? 1 : 0) - (K('arrowleft', 'a') ? 1 : 0); this.t += dt; this.turn += (want - this.turn) * (1 - Math.exp(-dt * 3)); const up = (K('arrowup', 'w') ? 1 : 0) - (K('arrowdown', 's') ? 1 : 0); this.climb += ((this.free ? up || this.aimY : 0) - this.climb) * (1 - Math.exp(-dt * 2.2)); this.fast += (((this.free ? K(' ', 'shift') : K('arrowup', 'w', ' ')) ? 1 : !this.free && K('arrowdown', 's') ? -0.45 : 0) - this.fast) * (1 - Math.exp(-dt * 2.5));
    if (!inside(this.x, this.z)) { const back = ((((Math.atan2(-this.x, this.z) * 180) / Math.PI - this.hd) % 360) + 540) % 360 - 180; this.turn = Math.max(-1, Math.min(1, back / 30)); }
    this.hd = (this.hd + this.turn * 74 * dt + 360) % 360; /* it leans into a turn, with some weight to it */ this.lean += (this.turn * 34 - this.lean) * (1 - Math.exp(-dt * 2.6)); this.bank = this.lean + Math.sin(this.t * 1.1) * 1.5; this.pitch = (this.free ? this.climb * 15 : this.fast * -5) + Math.sin(this.t * 0.8) * 1.2; const v = this.speed * (1 + this.fast * 0.75) * dt, a = (this.hd * Math.PI) / 180; this.x += Math.sin(a) * v; this.z -= Math.cos(a) * v;
    for (const t of this.targets) if (!this.found.has(t.id) && Math.hypot(t.x - this.x, t.z - this.z) < this.reach) { this.found.add(t.id); this.onFind(t); }
  }
}
