import { MOVING } from '../../../shared/model.ts';
import type { CityEvent, Delta, Entity, EnvReading, Observation, SourceHealth } from '../../../shared/model.ts';

type Fn = () => void;
/** Client mirror of the server's state, kept in step over Server-Sent Events. */
export class Live {
  entities = new Map<string, Entity>(); events = new Map<string, CityEvent>(); env = new Map<string, EnvReading>(); obs = new Map<string, Observation>(); health = new Map<string, SourceHealth>();
  skew = 0; connected = false; lastMsg = 0; private es: EventSource | null = null; private wait = 1000;
  onEntity: ((e: Entity, fresh: boolean) => void)[] = []; onDrop: ((id: string) => void)[] = []; onStatic: Fn[] = []; onEvents: ((added: CityEvent[], snapshot: boolean) => void)[] = []; onEnv: ((k: string) => void)[] = []; onObs: Fn[] = []; onState: Fn[] = []; onReset: Fn[] = [];
  now() { return Date.now() + this.skew; }
  get<T = any>(k: string): T | undefined { return this.env.get(k)?.value as T; }
  /** the page's own copy of the live city, when the server cannot give one */ private solo: Worker | null = null; private tries = 0;
  get alone() { return !!this.solo; }
  private goSolo() {
    if (this.solo || typeof Worker === 'undefined') return; this.endAide(); const w = (this.solo = new Worker(new URL('../solo/worker.ts', import.meta.url), { type: 'module' })), tell = () => w.postMessage({ awake: document.visibilityState === 'visible' });
    w.onmessage = (m) => { if (this.solo !== w) return; const { s, d, t } = m.data; this.lastMsg = Date.now(); if (s) { this.snapshot(s); this.state(true); } else if (d) this.delta(d, false); else if (t) this.clock(t); };
    document.addEventListener('visibilitychange', tell); w.onerror = () => { w.terminate(); if (this.solo === w) this.solo = null; };
  }
  /** what stands near a point, for a page that is on its own */
  near(lat: number, lon: number, r: number) {
    const k = 111195, c = Math.cos((lat * Math.PI) / 180), of = <T extends { lat?: number; lon?: number }>(l: Iterable<T>) => [...l].filter((x) => x.lat != null && x.lon != null).map((x) => ({ ...x, d: Math.round(Math.hypot((x.lat! - lat) * k, (x.lon! - lon) * k * c)) })).filter((x) => x.d <= r).sort((a, b) => a.d - b.d).slice(0, 60);
    return { entities: of(this.entities.values()), events: of(this.events.values()) };
  }
  /** feeds that turn the server away but answer a page's own route: the page brings those itself */
  private aide: Worker | null = null; private readonly AIDED = 'aircraft';
  private help() {
    if (this.aide || this.solo || typeof Worker === 'undefined' || !/error|stale/.test(this.health.get(this.AIDED)?.state ?? '')) return;
    const w = (this.aide = new Worker(new URL('../solo/worker.ts', import.meta.url), { type: 'module', name: this.AIDED })); const tell = () => w.postMessage({ awake: document.visibilityState === 'visible' }); document.addEventListener('visibilitychange', tell);
    w.onmessage = (m) => { if (this.aide !== w) return; const { s, d } = m.data; if (s ?? d) { const x = s ?? d; this.delta({ now: x.now, up: x.up, patch: x.patch, del: x.del, health: x.health } as Delta, false); } }; w.onerror = () => w.terminate();
  }
  private endAide() { this.aide?.terminate(); this.aide = null; }
  private endSolo() { this.solo?.terminate(); this.solo = null; }
  start() {
    this.es?.close(); this.tries++; if (!this.solo && this.tries === 1) setTimeout(() => { if (!this.connected) this.goSolo(); }, 5000); const es = (this.es = new EventSource('/api/stream')); this.lastMsg = Date.now();
    es.addEventListener('s', (m) => { this.wait = 1000; this.endSolo(); this.endAide(); this.snapshot(JSON.parse((m as MessageEvent).data)); this.state(true); setTimeout(() => this.help(), 8000); });
    es.addEventListener('d', (m) => { this.lastMsg = Date.now(); const d = JSON.parse((m as MessageEvent).data) as Delta; if (this.aide && d.health) d.health = d.health.filter((x) => x.id !== this.AIDED); this.delta(d, false); });
    es.addEventListener('t', (m) => { this.lastMsg = Date.now(); this.clock(+(m as MessageEvent).data); });
    es.onerror = () => { const had = this.connected && !this.solo; if (!this.solo) this.state(false); es.close(); if (this.es !== es) return; this.es = null; /* a dropped line is tried again at once; a server that does not answer is left alone for a while */ if (!had) this.goSolo(); const ms = had ? this.wait : Math.max(this.wait, this.solo ? 240e3 : 1000); setTimeout(() => this.start(), ms * (0.8 + Math.random() * 0.4)); this.wait = Math.min(30000, this.wait * 1.8); };
    if (!this.dog) this.dog = setInterval(() => { if (this.es && !this.solo && Date.now() - this.lastMsg > 45000) { this.state(false); this.es.close(); this.start(); } }, 10000);
  }
  private dog: any = 0;
  private state(c: boolean) { if (c !== this.connected) { this.connected = c; this.onState.forEach((f) => f()); } }
  private clock(t: number) { const s = t - Date.now(); this.skew = this.skew ? this.skew * 0.9 + s * 0.1 : s; }
  private snapshot(d: Delta) {
    const keep = new Set((d.up ?? []).map((e) => e.id)); for (const id of [...this.entities.keys()]) if (!keep.has(id)) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); }
    this.events.clear(); this.obs.clear(); this.env.clear(); this.lastMsg = Date.now(); this.delta(d, true);
  }
  private delta(d: Delta, snap: boolean) {
    this.clock(d.now); let st = false;
    for (const e of d.up ?? []) { this.entities.set(e.id, e); this.onEntity.forEach((f) => f(e, true)); if (!MOVING.has(e.kind)) st = true; }
    for (const p of d.patch ?? []) { const e = this.entities.get(p.id); if (!e) continue; for (const [k, v] of Object.entries(p)) if (v === null) delete (e as any)[k]; else (e as any)[k] = v; this.onEntity.forEach((f) => f(e, false)); if ((p.props || p.lat !== undefined) && !MOVING.has(e.kind)) st = true; }
    for (const id of d.del ?? []) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); st = true; }
    const added: CityEvent[] = []; for (const e of d.ev ?? []) { if (!this.events.has(e.id)) added.push(e); this.events.set(e.id, e); } for (const id of d.evDel ?? []) this.events.delete(id); if (d.ev || d.evDel || snap) this.onEvents.forEach((f) => f(added, snap));
    for (const r of d.env ?? []) { this.env.set(r.key, r); this.onEnv.forEach((f) => f(r.key)); }
    for (const o of d.obs ?? []) this.obs.set(o.id, o); for (const id of d.obsDel ?? []) this.obs.delete(id); if (d.obs || d.obsDel || snap) this.onObs.forEach((f) => f());
    for (const h of d.health ?? []) this.health.set(h.id, h); if (st) this.onStatic.forEach((f) => f());
  }
}
