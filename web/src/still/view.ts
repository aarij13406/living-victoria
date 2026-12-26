import { toX, toZ } from '../../../shared/geo.ts';

export interface StillMeta { az: number; tilt: number; mpp: number; tile: number; has: Record<string, string[]>; v?: string }
export type When = 'day' | 'night';
interface Pic { img: HTMLImageElement; ok: boolean; at: number; used: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * A picture map seen at a slant. Positions on screen are (u, v): metres to the right and metres up the picture.
 * m is metres to one CSS pixel. Movement is eased toward a goal, so a wheel click or a flick glides.
 */
export class View {
  u = 0; v = 0; m = 2; private g = { u: 0, v: 0, m: 2 }; W = 1; H = 1; dpr = 1; when: When = 'day'; moving = false; onMove: (() => void) | null = null; onUser: (() => void) | null = null;
  readonly ctx: CanvasRenderingContext2D; private have: Set<string>[] = []; private pics = new Map<string, Pic>(); private load = 0; private queue: string[] = []; private dirty = true; private top = 0; private frame = 0;
  private c: number; private s: number; private st: number; private ct: number; private fly: { a: number[]; b: number[]; t: number; T: number; hop: number } | null = null; box = { u0: 0, u1: 0, v0: 0, v1: 0 };
  constructor(public canvas: HTMLCanvasElement, private el: HTMLElement, public meta: StillMeta) {
    this.ctx = canvas.getContext('2d', { alpha: false })!; const a = (meta.az * Math.PI) / 180, t = (meta.tilt * Math.PI) / 180; this.c = Math.cos(a); this.s = Math.sin(a); this.st = Math.sin(t); this.ct = Math.cos(t);
    for (const [z, l] of Object.entries(meta.has)) { this.have[+z] = new Set(l); this.top = Math.max(this.top, +z); }
    const z = 2, S = meta.mpp * meta.tile * 2 ** z; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const k of this.have[z] ?? []) { const [x, y] = k.split('_').map(Number); x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } this.box = { u0: x0 * S, u1: x1 * S, v0: -y1 * S, v1: -y0 * S };
    this.input(); new ResizeObserver(() => this.resize()).observe(el); this.resize();
  }
  resize() { this.W = this.el.clientWidth; this.H = this.el.clientHeight; this.dpr = Math.min(2, devicePixelRatio || 1); this.canvas.width = Math.round(this.W * this.dpr); this.canvas.height = Math.round(this.H * this.dpr); this.dirty = true; }
  /** a place on the ground (x east, z south, h up, metres) in the picture's own metres */
  uv(x: number, z: number, h = 0): [number, number] { return [this.c * x + this.s * z, (this.s * x - this.c * z) * this.st + h * this.ct]; }
  ll(lon: number, lat: number, h = 0) { return this.uv(toX(lon), toZ(lat), h); }
  px(p: [number, number]): [number, number] { return [(p[0] - this.u) / this.m + this.W / 2, this.H / 2 - (p[1] - this.v) / this.m]; }
  /** which way a compass bearing points on screen, in radians clockwise from up */
  turn(deg: number) { const r = (deg * Math.PI) / 180, [u, v] = this.uv(Math.sin(r), -Math.cos(r)); return Math.atan2(u, v); }
  get least() { return 0.34; } get most() { return Math.max((this.box.u1 - this.box.u0) / this.W, (this.box.v1 - this.box.v0) / this.H) * 0.46; }
  private hold() { const g = this.g; g.m = clamp(g.m, this.least, this.most); const b = this.box, iu = Math.min((b.u1 - b.u0) * 0.42, this.W * g.m * 0.4), iv = Math.min((b.v1 - b.v0) * 0.42, this.H * g.m * 0.4); g.u = clamp(g.u, b.u0 + iu, b.u1 - iu); g.v = clamp(g.v, b.v0 + iv, b.v1 - iv); }
  set(p: [number, number], m: number) { this.u = this.g.u = p[0]; this.v = this.g.v = p[1]; this.m = this.g.m = m; this.fly = null; this.dirty = true; }
  goTo(p: [number, number], m: number, T?: number) { const d = Math.hypot(p[0] - this.u, p[1] - this.v), far = d / Math.max(this.W, 1); this.fly = { a: [this.u, this.v, Math.log(this.m)], b: [p[0], p[1], Math.log(clamp(m, this.least, this.most))], t: 0, T: T ?? clamp(0.9 + Math.log10(1 + d / 300) * 0.8, 0.9, 3.4), hop: Math.max(0, Math.log(far * 0.8) - Math.max(Math.log(this.m), Math.log(m))) }; this.g = { u: p[0], v: p[1], m: clamp(m, this.least, this.most) }; }
  /** keeps a moving thing in the middle */
  track(p: [number, number]) { this.g.u = p[0]; this.g.v = p[1]; }
  zoom(k: number, x = this.W / 2, y = this.H / 2) { this.fly = null; const m = clamp(this.g.m * k, this.least, this.most), d = this.g.m - m; this.g.u += (x - this.W / 2) * d; this.g.v -= (y - this.H / 2) * d; this.g.m = m; this.hold(); this.onUser?.(); }

  private input() {
    const el = this.canvas, P = new Map<number, [number, number]>(); let far = 0, vx = 0, vy = 0, last = 0, pinch = 0;
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); far = vx = vy = 0; last = performance.now(); pinch = 0; this.fly = null; this.g = { u: this.u, v: this.v, m: this.g.m }; });
    el.addEventListener('pointermove', (e) => {
      const p = P.get(e.pointerId); if (!p) return; const dx = e.offsetX - p[0], dy = e.offsetY - p[1]; far += Math.abs(dx) + Math.abs(dy); if (P.size === 1 && far < 4) return; p[0] = e.offsetX; p[1] = e.offsetY; if (P.size === 1) this.onUser?.();
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) { this.zoom(pinch / Math.max(d, 1), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); this.m = this.g.m; } pinch = d; this.g.u -= (dx * this.m) / 2; this.g.v += (dy * this.m) / 2; this.u = this.g.u; this.v = this.g.v; this.dirty = true; return; }
      const n = performance.now(), dt = Math.max(1, n - last); last = n; vx = vx * 0.6 + (dx / dt) * 0.4; vy = vy * 0.6 + (dy / dt) * 0.4; this.g.u -= dx * this.m; this.g.v += dy * this.m; this.hold(); this.u = this.g.u; this.v = this.g.v; this.dirty = true; el.classList.add('drag');
    });
    const up = (e: PointerEvent) => { if (!P.delete(e.pointerId)) return; pinch = 0; if (!P.size) { el.classList.remove('drag'); if (far > 6 && performance.now() - last < 60) { this.g.u -= vx * 260 * this.m; this.g.v += vy * 260 * this.m; this.hold(); } this.dragged = far > 6; } };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 18 : 1), -240, 240) * (e.ctrlKey ? 0.008 : 0.0018)), e.offsetX, e.offsetY); }, { passive: false });
    el.addEventListener('dblclick', (e) => this.zoom(0.45, e.offsetX, e.offsetY));
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).closest?.('input') || e.metaKey || e.ctrlKey) return; const s = 130 * this.m, k: Record<string, () => void> = { ArrowLeft: () => (this.g.u -= s), ArrowRight: () => (this.g.u += s), ArrowUp: () => (this.g.v += s), ArrowDown: () => (this.g.v -= s), '+': () => this.zoom(0.7), '=': () => this.zoom(0.7), '-': () => this.zoom(1.4) }; if (k[e.key]) { this.fly = null; k[e.key](); this.hold(); this.onUser?.(); } });
  }
  dragged = false;

  /** Advance and draw. Returns whether the picture moved. */
  step(dt: number): boolean {
    const g = this.g, u = this.u, v = this.v, m = this.m;
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / f.T); const e = ease(f.t), L = (i: number) => f.a[i] + (f.b[i] - f.a[i]) * e; this.u = L(0); this.v = L(1); this.m = Math.exp(L(2) + Math.sin(f.t * Math.PI) ** 2 * f.hop); if (f.t >= 1) this.fly = null; }
    else { const k = 1 - Math.exp(-dt * 9); if (Math.abs(g.m / this.m - 1) > 2e-4) { const n = Math.exp(Math.log(this.m) + (Math.log(g.m) - Math.log(this.m)) * k), r = (this.m - n) / (this.m - g.m || 1); this.u += (g.u - this.u) * clamp(r, 0, 1); this.v += (g.v - this.v) * clamp(r, 0, 1); this.m = n; } else { this.m = g.m; this.u += (g.u - this.u) * k; this.v += (g.v - this.v) * k; if (Math.hypot(g.u - this.u, g.v - this.v) < this.m * 0.05) { this.u = g.u; this.v = g.v; } } }
    this.moving = u !== this.u || v !== this.v || m !== this.m; if (this.moving || this.dirty) { this.dirty = false; this.draw(); if (this.moving) this.onMove?.(); } return this.moving;
  }
  setWhen(w: When) { if (w === this.when) return; this.when = w; this.queue = []; this.dirty = true; }
  private pic(z: number, x: number, y: number, ask: boolean): Pic | null {
    const k = `${this.when}/${z}/${x}_${y}`; let p = this.pics.get(k); if (p) p.used = this.frame; else if (ask && !this.queue.includes(k)) this.queue.push(k); return p?.ok ? p : null;
  }
  private pump() {
    if (this.queue.length > 60) this.queue.splice(0, this.queue.length - 60);
    while (this.load < 10 && this.queue.length) { const k = this.queue.pop()!; if (this.pics.has(k)) continue; const img = new Image(), p: Pic = { img, ok: false, at: 0, used: this.frame }; this.pics.set(k, p); this.load++; img.decoding = 'async'; img.src = `/city/still/${k}.webp?v=${this.meta.v ?? ''}`; img.decode().then(() => { p.ok = true; p.at = performance.now(); this.dirty = true; }).catch(() => { setTimeout(() => this.pics.delete(k), 5000); }).finally(() => { this.load--; this.pump(); }); }
    if (this.pics.size > 260) for (const [k, p] of [...this.pics].filter(([, p]) => p.ok && this.frame - p.used > 60).sort((a, b) => a[1].used - b[1].used).slice(0, this.pics.size - 220)) { p.img.src = ''; this.pics.delete(k); }
  }
  get waiting() { return this.load + this.queue.length; }
  private draw() {
    this.frame++; const c = this.ctx, d = this.dpr, T = this.meta.tile, now = performance.now(), W = this.canvas.width, H = this.canvas.height; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = this.moving ? 'low' : 'high'; c.fillStyle = this.when === 'day' ? '#386a79' : '#000d2b'; c.fillRect(0, 0, W, H);
    const z = clamp(Math.floor(Math.log2(this.m / d / this.meta.mpp) + 0.3), 0, this.top), S = this.meta.mpp * T * 2 ** z, k = d / this.m, ox = W / 2 - this.u * k, oy = H / 2 + this.v * k, w = S * k, x0 = Math.floor(-ox / w), x1 = Math.floor((W - ox) / w), y0 = Math.floor(-oy / w), y1 = Math.floor((H - oy) / w), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const L: [number, number][] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.push([x, y]); L.sort((a, b) => Math.hypot(b[0] - cx, b[1] - cy) - Math.hypot(a[0] - cx, a[1] - cy)); /* asked for last, fetched first */
    for (const [x, y] of L) {
      const X = Math.round(ox + x * w), Y = Math.round(oy + y * w), X1 = Math.round(ox + (x + 1) * w), Y1 = Math.round(oy + (y + 1) * w); let asked = false, own: Pic | null = null, under: [Pic, number, number, number, number] | null = null;
      for (let q = z, a = x, b = y; q <= this.top; q++, a = Math.floor(a / 2), b = Math.floor(b / 2)) { if (!this.have[q]?.has(`${a}_${b}`)) continue; const p = this.pic(q, a, b, !asked); asked = true; if (!p) continue; if (q === z) { own = p; if (now - p.at > 180) break; continue; } const n = 2 ** (q - z), s = T / n; under = [p, (x - a * n) * s, (y - b * n) * s, s, s]; break; }
      if (under) c.drawImage(under[0].img, under[1], under[2], under[3], under[4], X, Y, X1 - X, Y1 - Y);
      if (own) { const f = under ? Math.min(1, (now - own.at) / 180) : 1; if (f < 1) { c.globalAlpha = f; this.dirty = true; } c.drawImage(own.img, X, Y, X1 - X, Y1 - Y); c.globalAlpha = 1; }
    }
    this.pump();
  }
}
