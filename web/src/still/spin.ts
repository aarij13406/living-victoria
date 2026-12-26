import { h, svg } from '../ui/dom.ts';
export interface SpinScene { id: string; name: string; x: number; z: number; dist: number; tilt: number; az: number; when: string }
export interface SpinMeta { w: number; h: number; fov: number; frames: number; fps: number; v?: string; scenes: SpinScene[] }
/**
 * A place in 3D that can be turned with the mouse on any computer: a film of one full turn, drawn by the 3D engine, in which every
 * frame's camera is known, so live things can be put where they are. Dragging winds the film; left alone it turns by itself.
 */
export class Spin {
  el: HTMLElement; private vid = h('video', { muted: true, loop: true, playsInline: true, preload: 'auto' }) as HTMLVideoElement; private bar: HTMLElement; private note = h('p', { class: 'spinnote' }); s!: SpinScene; az = 0; zoom = 1; private zg = 1; W = 1; H = 1; ready = false; private rest: any = 0; private want: number | null = null; private busy = false; private urls = new Map<string, string>(); private y0 = 0; private c = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, rx: 0, rz: 0, ux: 0, uy: 0, uz: 0, k: 1, ox: 0, oy: 0 }; private speed = 0.55;
  constructor(public meta: SpinMeta, private height: (x: number, z: number) => number, private hooks: { click: (x: number, y: number) => void; hover: (x: number, y: number) => void; close: () => void; scene: (s: SpinScene) => void }) {
    this.vid.muted = true; this.bar = h('div', { class: 'spinbar' }); this.el = h('div', { class: 'spin', hidden: true }, this.vid, this.note, this.bar); this.input();
  }
  private url(k: string) { return `/city/spin/${k}.mp4?v=${this.meta.v ?? ''}`; }
  private async get(k: string, tell?: (p: number) => void) { const have = this.urls.get(k); if (have) return have; const r = await fetch(this.url(k)); if (!r.ok) throw new Error(`HTTP ${r.status}`); const n = Number(r.headers.get('content-length')) || 0, rd = r.body!.getReader(), parts: Uint8Array[] = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (n) tell?.(got / n); } const u = URL.createObjectURL(new Blob(parts as BlobPart[], { type: 'video/mp4' })); this.urls.set(k, u); return u; }
  /** the light film is there in a moment; the sharp one takes its place, at the same angle, once it has come */
  private async sharpen(s: SpinScene) { if (this.W * devicePixelRatio < 900) return; let u: string; try { u = await this.get(s.id); } catch { return; } const ok = () => this.s === s && !this.el.hidden; if (!ok()) return; const b = h('video', { muted: true, loop: true, playsInline: true, preload: 'auto' }) as HTMLVideoElement; b.muted = true; b.src = u; b.style.cssText = this.vid.style.cssText; await new Promise((r) => b.addEventListener('loadeddata', r, { once: true })); while (ok() && this.hands) await new Promise((r) => setTimeout(r, 200)); if (!ok()) return; const a = this.vid; b.currentTime = a.currentTime + (a.paused ? 0 : 0.06); await new Promise((r) => b.addEventListener('seeked', r, { once: true })); if (!ok()) return; this.want = null; this.busy = false; this.input(b); a.before(b); this.vid = b; if (!a.paused) { await b.play().catch(() => {}); b.playbackRate = this.speed; } this.tell(b); a.remove(); a.removeAttribute('src'); a.load(); }
  async open(id = this.meta.scenes[0].id) {
    const s = this.meta.scenes.find((x) => x.id === id) ?? this.meta.scenes[0]; this.s = s; this.el.hidden = false; this.ready = false; this.zoom = this.zg = 1; this.az = s.az; this.y0 = Math.max(0, this.height(s.x, s.z)); this.vid.poster = `/city/spin/${s.id}.jpg?v=${this.meta.v ?? ''}`; this.note.textContent = 'Loading the 3D view'; this.note.hidden = false; this.hooks.scene(s);
    this.bar.replaceChildren(h('button', { class: 'back', onclick: () => this.close() }, svg('M15 5l-7 7 7 7', 16), 'Back to the map'), ...this.meta.scenes.map((x) => h('button', { class: x.id === s.id ? 'on' : '', onclick: () => void this.open(x.id) }, x.name)));
    let u: string; try { u = await this.get(s.id + '-s', (k) => { if (this.s === s) this.note.textContent = `Loading the 3D view, ${Math.min(99, Math.round(k * 100))}%`; }); } catch { this.note.textContent = 'The 3D view could not be loaded. Try again in a moment.'; return; }
    if (this.s !== s || this.el.hidden) return; this.vid.src = u; await this.vid.play().catch(() => {}); this.vid.playbackRate = this.speed; this.ready = true; this.note.textContent = 'Drag to turn, scroll to move closer'; setTimeout(() => (this.note.hidden = true), 4200); this.tell(this.vid); void this.sharpen(s);
  }
  close() { this.el.hidden = true; this.vid.pause(); this.hooks.close(); }
  /** keeps the angle that the picture on screen was drawn at */
  private tell(v: any) { if (v.told) return; v.told = true; if (v.requestVideoFrameCallback) { const g = (_n: number, m: any) => { if (this.vid !== v) return; this.set(m.mediaTime); v.requestVideoFrameCallback(g); }; v.requestVideoFrameCallback(g); } else setInterval(() => { if (this.vid === v) this.set(v.currentTime); }, 30); }
  private get len() { return this.meta.frames / this.meta.fps; }
  private set(t: number) { this.az = this.s.az + (Math.floor((t % this.len) * this.meta.fps + 0.01) / this.meta.frames) * 360; }
  private seek() { if (this.busy || this.want == null) return; const t = this.want; this.want = null; this.busy = true; this.vid.currentTime = t; const go = () => { this.busy = false; this.seek(); }; this.vid.addEventListener('seeked', go, { once: true }); }
  private input(v: HTMLVideoElement) {
    const P = new Map<number, [number, number]>(); let far = 0, t = 0, pinch = 0;
    v.addEventListener('pointerdown', (e) => { v.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); far = 0; pinch = 0; t = v.currentTime; clearTimeout(this.rest); this.hands = true; });
    v.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) { this.hooks.hover(e.clientX, e.clientY); return; } const dx = e.offsetX - p[0]; far += Math.abs(dx) + Math.abs(e.offsetY - p[1]); p[0] = e.offsetX; p[1] = e.offsetY; if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zg = Math.min(2.4, Math.max(1, (this.zg * d) / pinch)); pinch = d; return; } if (far < 5 || !this.ready) return; v.pause(); t = (((t + (dx / 5.2 / this.zoom) / this.meta.fps) % this.len) + this.len) % this.len; this.want = t; this.seek(); });
    const up = (e: PointerEvent) => { if (!P.delete(e.pointerId) || P.size) return; this.hands = false; if (far < 6) this.hooks.click(e.clientX, e.clientY); this.rest = setTimeout(() => { if (!this.el.hidden && !this.held) { void v.play().catch(() => {}); v.playbackRate = this.speed; } }, 2600); }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
    v.addEventListener('wheel', (e) => { e.preventDefault(); this.zg = Math.min(2.4, Math.max(1, this.zg * Math.exp(-e.deltaY * 0.0012))); }, { passive: false });
  }
  private hands = false; /** stops turning by itself while something is being read */ held = false;
  hold(on: boolean) { this.held = on; if (on) this.vid.pause(); else if (!this.el.hidden && this.ready) void this.vid.play().catch(() => {}); }
  step(W: number, H: number, dt: number) {
    this.W = W; this.H = H; this.zoom += (this.zg - this.zoom) * (1 - Math.exp(-dt * 9)); const s = Math.max(W / this.meta.w, H / this.meta.h) * this.zoom, w = this.meta.w * s, hh = this.meta.h * s; this.vid.style.cssText = `width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;left:${((W - w) / 2).toFixed(1)}px;top:${((H - hh) / 2).toFixed(1)}px`;
    const a = (this.az * Math.PI) / 180, t = (this.s.tilt * Math.PI) / 180, C = this.c; C.fx = Math.sin(a) * Math.cos(t); C.fy = -Math.sin(t); C.fz = -Math.cos(a) * Math.cos(t); C.rx = Math.cos(a); C.rz = Math.sin(a); C.ux = Math.sin(a) * Math.sin(t); C.uy = Math.cos(t); C.uz = -Math.cos(a) * Math.sin(t); C.x = this.s.x - C.fx * this.s.dist; C.y = this.y0 - C.fy * this.s.dist; C.z = this.s.z - C.fz * this.s.dist; C.k = hh / 2 / Math.tan((this.meta.fov * Math.PI) / 360);
  }
  px(x: number, y: number, z: number): [number, number] { const C = this.c, dx = x - C.x, dy = y - C.y, dz = z - C.z, d = dx * C.fx + dy * C.fy + dz * C.fz; if (d < 60 || d > this.s.dist * 2.3) return [-9999, -9999]; return [this.W / 2 + ((dx * C.rx + dz * C.rz) / d) * C.k, this.H / 2 - ((dx * C.ux + dy * C.uy + dz * C.uz) / d) * C.k]; }
  get m() { return this.s.dist / this.c.k; }
}
