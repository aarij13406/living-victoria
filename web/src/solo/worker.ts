/**
 * The live city, held by the page itself. The same feeds, store and rules as the server, for when the server is resting or
 * out of its free allowance: this page then asks the feeds on its own, through /api/feed, and nobody meets an empty city.
 */
import { Buffer } from 'buffer/';
import { via } from '../../../server/src/core/http.ts';
import { Store } from '../../../server/src/core/store.ts';
import { Runner } from '../../../server/src/core/runtime.ts';
import { Intelligence } from '../../../server/src/intel/engine.ts';
const G = globalThis as any, MIRROR = self.location.origin + '/api/feed-kept'; G.Buffer ??= Buffer; G.process ??= { env: {} }; G.__MIRROR__ = MIRROR;
AbortSignal.any ??= ((l: AbortSignal[]) => l[l.length - 1]) as any;
via.url = (u) => (u.startsWith(MIRROR) ? u : '/api/feed?u=' + encodeURIComponent(u));
const post = (m: unknown) => (self as any).postMessage(m);
/** the name says which feeds to hold: all, or only those the server cannot reach */
const only = self.name ? new Set(self.name.split(',')) : null;
const { ADAPTERS: every, RULES } = await import('virtual:feeds');
const ADAPTERS = every.filter((a) => a.poll && (!only || only.has(a.id))).map((a) => ({ ...a, intervalMs: Math.max(a.intervalMs, 15e3) }));
const mem = new Map<string, unknown>(), db: any = { kvGet: (k: string) => mem.get(k), kvSet: (k: string, v: unknown) => void mem.set(k, v), writeHealth() {} };
const store = new Store(), intel = new Intelligence(store, db, RULES); let awake = true, started = false; const held: (() => void)[] = [];
store.onDelta((d) => { if (started) post({ d }); });
// buses and ships first; the rest follow within a few seconds
const rank = (id: string) => (/^transit|openwaters/.test(id) ? 0 : /uvec|compan|startup/.test(id) ? 1 : 2);
const runners = ADAPTERS.sort((a, b) => rank(a.id) - rank(b.id)).map((a) => new Runner(a, store, db, {}, (f, ms) => setTimeout(() => (awake ? f() : held.push(f)), ms) as any));
runners.forEach((r, i) => r.start(i * 120));
let at = 0; const beat = () => { if (!awake) return; const now = Date.now(); store.sweep(now); if (now - at > 15e3) { at = now; if (!only) intel.tick(now); for (const r of runners) r.checkStale(); } if (!started && store.entities.size) { store.flush(); started = true; post({ s: store.snapshot() }); } else store.flush(); if (started) post({ t: now }); };
setInterval(beat, 1500); setTimeout(beat, 700);
self.addEventListener('message', (e: MessageEvent) => { awake = !!e.data.awake; if (awake) { held.splice(0).forEach((f) => f()); beat(); } });
