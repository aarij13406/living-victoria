import './show.css';
import type { Live } from '../live/store.ts';
import { ICONS } from '../live/icons.ts';
import { MOVING, type Entity } from '../../../shared/model.ts';
import { CITY } from '../../../shared/city.ts';
import { h, safeUrl, svg } from '../ui/dom.ts';
import { Flight, type Target } from './plane.ts';
import { Pulse } from './pulse.ts';
import { count, startCounting } from './count.ts';

/** What the opening can do to the city it stands in front of; the 3D city and the picture map each have their own way. */
export interface Stage {
  live: Live; /** where to fly, in the map's own metres */ xz: (e: Entity) => [number, number];
  go: (id: string) => void; ride: (id: string) => void; /** names a thing on the map without opening its card */ spot: (id: string | null) => void; onScreen: (id: string) => boolean;
  fly: () => void; spin: () => void; walk: () => void; /** on foot at street level */ foot: () => void; /** the camera goes from one live thing to the next */ watch: () => void; /** close to one live thing */ look: (id: string) => void; layer: (id: string) => void; /** calls back the first time a visitor takes hold of the map */ touched: (f: () => void) => void; home: () => void;
}
const P = { play: 'M8 5l11 7-11 7z', free: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3', spin: 'M12 4c4.4 0 8 1.6 8 3.5S16.400 11 12 11 4 9.400 4 7.500 7.600 4 12 4zM4 7.500v9C4 18.400 7.600 20 12 20s8-1.600 8-3.500v-9M12 11v9', x: 'M6 6l12 12M18 6L6 18', walk: 'M13 5a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM10 21l2-6 3 3v3M12 15l-1-4 2-4 3 3 3 1M11 7l-3 2-1 3', list: 'M8 6h12M8 12h12M8 18h12M4 6v.1M4 12v.1M4 18v.1' };
const KIND: [string, string, string][] = [['startups', 'Startups', 'star'], ['companies', 'Companies', 'venue'], ['founder-support', 'Founder help', 'flag']];

export class Show {
  pulse: Pulse;   hero: HTMLElement; dock = h('nav', { class: 'dock', 'aria-label': 'What to explore' }); private dir = h('aside', { class: 'dir', hidden: true, 'aria-label': 'Who builds here' }); private hud = h('div', { class: 'hud', hidden: true }); private timer: ReturnType<typeof setInterval> | 0 = 0; private i = 0; private sig = ''; private tab = 'startups';
  constructor(private s: Stage, private root: HTMLElement) {
    const go = (f: () => void) => () => { this.dismiss(); f(); };
    this.hero = h('section', { class: 'hero', 'aria-label': 'Welcome' }, h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.dismiss() }, svg(P.x, 15)), h('p', { class: 'on' }, h('i'), 'Live right now'), h('h2', {}, 'See who’s building in Victoria'), h('p', { class: 'say' }),
      h('div', { class: 'cta' }, h('button', { class: 'big', onclick: go(() => this.list('startups')) }, svg(ICONS.star, 18), 'Meet the startups'), h('button', { onclick: go(s.watch) }, svg(P.play, 18), 'Watch it live'), h('button', { onclick: go(() => this.bus()) }, svg(ICONS.bus, 18), 'Ride a live bus'), h('button', { onclick: go(s.foot) }, svg(P.walk, 18), 'Walk the streets'), h('button', { onclick: go(s.fly) }, svg(ICONS.plane, 18), 'Fly a seaplane')), h('div', { class: 'now' }));
    this.pulse = new Pulse(s.live, s.xz, () => this.targets(), [], (id) => { this.dismiss(); this.shut(); s.look(id); }, () => { this.dismiss(); this.shut(); s.watch(); }); startCounting(document.body.classList.contains('flat')); root.append(this.hero, this.dir, this.dock, this.hud, this.pulse.el); void fetch('/city/places.json').then((r) => r.json()).then((d) => this.pulse.setMarks(d.poi.filter((p: any) => p.w && p.n.length < 32 && /museum|attraction|stadium|university|library|monument|theatre|hospital|college|castle|station|hotel/.test(p.k)).map((p: any) => ({ n: p.n, x: p.x, z: -p.y })))).catch(() => {}); document.body.classList.add('showing'); this.refresh(); setInterval(() => this.refresh(), 4000); s.live.onStatic.push(() => this.refresh()); s.touched(() => this.dismiss());
    this.timer = setInterval(() => this.next(), 2600); setTimeout(() => this.next(), 700);
  }
  private of(l: string) { return [...this.s.live.entities.values()].filter((e) => e.props.layer === l); }
  private kinds(...k: string[]) { return [...this.s.live.entities.values()].filter((e) => k.includes(e.kind)); }
  private builders() { return KIND.flatMap(([l]) => this.of(l)); }
  /** one thing after another is named on the map while the opening stands */
  private next() {
    if (this.hero.hidden || this.gone) return; const E = [...this.of('startups'), ...this.of('companies').slice(0, 30), ...this.of('founder-support')].filter((e) => this.s.onScreen(e.id)), B = this.kinds('bus').filter((e) => this.s.onScreen(e.id)), V = this.kinds('vessel', 'ferry').filter((e) => this.s.onScreen(e.id)); this.i++;
    const from = this.i % 5 === 3 && B.length ? B : this.i % 5 === 0 && V.length ? V : E; if (from.length) this.s.spot(from[(this.i * 7) % from.length].id);
  }
  private gone = false;
  dismiss() { if (this.hero.hidden || this.gone) return; this.gone = true; this.hero.classList.add('bye'); clearInterval(this.timer as any); this.s.spot(null); setTimeout(() => { this.hero.hidden = true; document.body.classList.remove('showing'); }, 380); }
  private refresh() {
    const n = { startups: this.of('startups').length, companies: this.of('companies').length, help: this.of('founder-support').length, bus: this.kinds('bus').length, sea: this.kinds('vessel', 'ferry').length, air: this.kinds('aircraft', 'helicopter').length, cam: this.kinds('camera').length, wild: this.kinds('wildlife').length }, sig = JSON.stringify(n); if (sig === this.sig) return; this.sig = sig; const all = n.startups + n.companies + n.help;
    this.hero.querySelector('.say')!.textContent = `${all || 'The'} startups, companies and founder programs, with BC Transit buses, ships and planes moving around them. ${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} anything to see what it is and visit it.`;
    this.hero.querySelector('.now')!.replaceChildren(...([[n.startups, 'startups'], [n.companies, 'companies'], [n.help, 'founder programs'], [n.bus, 'buses'], [n.sea, 'ships and boats'], [n.air, 'aircraft']] as [number, string][]).filter(([k]) => k).map(([k, w]) => h('span', {}, h('b', {}, String(k)), w)));
    const chip = (icon: string, name: string, c: number | null, f: () => void, cls = '') => (c === 0 ? null : h('button', { class: cls, onclick: () => { this.dismiss(); f(); } }, svg(icon, 18), h('span', {}, name), c ? h('b', {}, String(c)) : null)), cyc = (k: string[], ride = false) => () => this.cycle(k, ride);
    this.dock.replaceChildren(...([chip(ICONS.star, 'Startups', n.startups, () => this.list('startups'), 'gold'), chip(ICONS.venue, 'Companies', n.companies, () => this.list('companies')), chip(ICONS.flag, 'Founder help', n.help, () => this.list('founder-support')), chip(ICONS.bus, 'BC Transit', n.bus, () => this.bus()), chip(ICONS.boat, 'Ships', n.sea, cyc(['ferry', 'vessel'], true)), chip(ICONS.plane, 'Aircraft', n.air, cyc(['aircraft', 'helicopter'], true)), chip(ICONS.camera, 'Road cameras', n.cam, cyc(['camera'])), chip(ICONS.bird ?? ICONS.star, 'Wildlife', n.wild, () => { this.s.layer('wildlife'); this.cycle(['wildlife']); }), chip(P.list, 'Founder walks', null, () => this.s.walk()), chip(P.walk, 'Walk', null, () => this.s.foot(), 'gold'), chip(P.free, 'Roam free', null, () => this.s.spin(), 'gold'), chip(ICONS.plane, 'Seaplane', null, () => this.s.fly(), 'gold')].filter(Boolean) as Node[]));
  }
  private at = new Map<string, number>();
  private cycle(kinds: string[], ride = false) { const [cx, cz] = [-150, 500], L = this.kinds(...kinds).map((e) => ({ e, d: Math.hypot(this.s.xz(e)[0] - cx, this.s.xz(e)[1] - cz) - (e.speed ?? 0) * 260 - (Number(e.props.length) || 0) * 9 })).sort((a, b) => a.d - b.d); if (!L.length) return; const k = kinds.join(), i = (this.at.get(k) ?? -1) + 1; this.at.set(k, i); const e = L[i % Math.min(L.length, 12)].e; if (ride && MOVING.has(e.kind)) this.s.ride(e.id); else this.s.go(e.id); }
  bus() { this.cycle(['bus'], true); }
  /** the people: everyone on the map, a click away */
  list(tab = this.tab) {
    count('list', undefined, true); this.tab = tab; const q = h('input', { type: 'search', placeholder: 'Search by name or what they do', 'aria-label': 'Search the list' }), body = h('div', { class: 'people' });
    const draw = () => { const s = q.value.trim().toLowerCase(), L = (s ? this.builders() : this.of(this.tab)).filter((e) => !s || `${e.label} ${e.props.sector ?? ''} ${e.props.about ?? ''}`.toLowerCase().includes(s)).sort((a, b) => a.label.localeCompare(b.label)); body.replaceChildren(...L.map((e) => { const u = safeUrl(e.props.url); return h('article', { class: 'k-' + e.props.layer }, h('button', { onclick: () => { this.s.go(e.id); if (innerWidth < 760) this.shut(); } }, h('strong', {}, e.label), h('em', {}, String(e.props.sector ?? e.props.kind ?? '')), h('span', {}, String(e.props.about ?? ''))), u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, 'Visit website') : null); })); if (!L.length) body.append(h('p', { class: 'quiet' }, 'Nobody by that name yet.')); };
    this.dir.replaceChildren(h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.shut() }, svg(P.x, 14)), h('h2', {}, 'Who builds here'), h('div', { class: 'tabs' }, ...KIND.map(([l, n]) => h('button', { class: l === tab ? 'on' : '', onclick: () => this.list(l) }, n, h('b', {}, String(this.of(l).length))))), q, body, h('p', { class: 'quiet add' }, 'Building something in Victoria? ', CITY.by?.url ? h('a', { href: CITY.by.url, target: '_blank', rel: 'noopener noreferrer' }, 'Ask UVEC to add you') : 'Ask to be added', '.')); q.addEventListener('input', draw); draw(); this.dir.hidden = false; document.body.classList.add('listing'); this.s.layer(tab);
  }
  shut() { this.dir.hidden = true; document.body.classList.remove('listing'); }

  // ---- flying
  targets(): Target[] { return this.builders().map((e) => { const [x, z] = this.s.xz(e); return { id: e.id, name: e.label, sub: String(e.props.sector ?? e.props.kind ?? ''), x, z }; }); }
  /** what a pilot sees: how many are found, who comes next, and who was just flown over */
  flying(f: Flight, land: () => void) {
    this.dismiss(); this.shut(); document.body.classList.add('flying'); const n = h('b', {}, '0'), of = document.createTextNode(''), all = h('span', {}, n, of), next = h('span', { class: 'next' }), pop = h('div', { class: 'found' }), tip = h('p', { class: 'tip' }, matchMedia('(pointer: coarse)').matches ? 'Hold the left or right side of the screen to turn' : 'Arrow keys turn, up and down change speed. Or hold the mouse where you want to go'); this.hud.replaceChildren(h('div', { class: 'score' }, svg(ICONS.star, 18), all, h('button', { onclick: land }, 'Land')), next, pop, tip); this.hud.hidden = false; setTimeout(() => tip.classList.add('bye'), 9000); let popT: any = 0;
    count('seaplane'); return { found: (t: Target) => { count('found'); n.textContent = String(f.found.size); pop.replaceChildren(h('strong', {}, t.name), h('em', {}, t.sub)); pop.classList.remove('on'); void pop.offsetWidth; pop.classList.add('on'); clearTimeout(popT); popT = setTimeout(() => pop.classList.remove('on'), 2600); }, tick: () => { /* a flight can start before the places have arrived */ if (!f.targets.length) f.targets = this.targets(); all.parentElement!.hidden = !f.targets.length; of.textContent = ` of ${f.targets.length} discovered`; if (!f.targets.length) { next.textContent = ''; return; } const x = f.next(); next.textContent = x ? `Next: ${x.t.name}, ${x.d < 950 ? `${Math.round(x.d / 50) * 50} m` : `${(x.d / 1000).toFixed(1)} km`}` : 'You found everyone'; } };
  }
  landed(f: Flight) { this.hud.hidden = true; document.body.classList.remove('flying'); const L = [...f.found].reverse().map((id) => f.targets.find((t) => t.id === id)!); if (!L.length) return; this.dir.replaceChildren(h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.shut() }, svg(P.x, 14)), h('h2', {}, `You discovered ${L.length} of ${f.targets.length}`), h('div', { class: 'acts' }, h('button', { class: 'pri', onclick: () => { this.shut(); this.s.fly(); } }, 'Fly again')), h('div', { class: 'people' }, ...L.map((t) => h('article', { class: 'k-' + this.s.live.entities.get(t.id)?.props.layer }, h('button', { onclick: () => this.s.go(t.id) }, h('strong', {}, t.name), h('em', {}, t.sub)))))); this.dir.hidden = false; document.body.classList.add('listing'); }
}
