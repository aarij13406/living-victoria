import { defineAdapter, localTime, plain } from '../../../../server/src/core/adapter.ts';
import type { CityEvent, Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * BC Ferries at Swartz Bay: the next sailings, how full they are, and what is late or cancelled. From bcferriesapi.ca, an
 * unofficial service that reads the public BC Ferries site. The ferries on the water are drawn from their own ship
 * positions (AIS), not from this.
 */
const API = 'https://www.bcferriesapi.ca/v2/capacity/', AT = { lat: 48.6888, lon: -123.4108 }, MIN = 60e3, LATE = 15, HERE = 'SWB';
const PORT: Record<string, string> = { TSA: 'Tsawwassen', SWB: 'Swartz Bay', SGI: 'the Southern Gulf Islands', FUL: 'Fulford Harbour' };
interface Sailing { serviceDate?: string; scheduledTime?: string; time?: string; actualDepartureTime?: string; sailingStatus?: string; status?: string; statusText?: string; vesselName?: string; fill?: number; capacityKnown?: boolean }
interface Route { fromTerminalCode: string; toTerminalCode: string; serviceDate?: string; dataStatus?: string; sourceURL?: string; observedAt?: string; checkedAt?: string; sailings?: Sailing[] }

/** "5:15 am" on a day, in the city's time */
export function clock(day: string | undefined, s: string | undefined): number | undefined {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([ap])\.?m/i.exec(s ?? ''); if (!m || !day) return undefined;
  return localTime(`${day.slice(0, 10)} ${(+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0)}:${m[2]}`);
}
const hm = (t: number) => new Date(t).toLocaleTimeString('en-CA', { timeZone: CITY.tz, hour: 'numeric', minute: '2-digit' });

export function terminal(routes: Route[], now: number): { entity: Entity; events: CityEvent[] } {
  const props: Record<string, unknown> = {}, events: CityEvent[] = []; let seen = 0;
  for (const r of routes.filter((x) => (x.fromTerminalCode === HERE || x.toTerminalCode === HERE) && x.dataStatus !== 'unavailable')) {
    const out = r.fromTerminalCode === HERE, far = PORT[out ? r.toTerminalCode : r.fromTerminalCode] ?? (out ? r.toTerminalCode : r.fromTerminalCode), way = out ? `To ${far}` : `From ${far}`;
    seen = Math.max(seen, Date.parse(r.observedAt ?? '') || Date.parse(r.checkedAt ?? '') || 0);
    const l = (r.sailings ?? []).map((s) => { const day = s.serviceDate ?? r.serviceDate; return { s, at: clock(day, s.scheduledTime ?? s.time), left: clock(day, s.actualDepartureTime), off: /cancel/i.test(`${s.sailingStatus} ${s.status} ${s.statusText}`) }; });
    const next = l.filter((x) => x.at !== undefined && x.at > now && !x.off).sort((a, b) => a.at! - b.at!).slice(0, 2);
    if (next.length) props[way] = next.map((x) => hm(x.at!) + (x.s.capacityKnown && typeof x.s.fill === 'number' ? `, ${Math.round(x.s.fill)}% full` : '')).join('; ');
    for (const { s, at, left, off } of l) {
      if (at === undefined || Math.abs(now - at) > (off ? 6 : 2) * 60 * MIN) continue; const late = left === undefined ? 0 : Math.round((left - at) / MIN); if (!off && late < LATE) continue;
      const trip = out ? `Swartz Bay to ${far}` : `${far.charAt(0).toUpperCase() + far.slice(1)} to Swartz Bay`;
      events.push({ id: `ferries-swartz-bay:${r.fromTerminalCode}-${r.toTerminalCode}:${at}`, kind: 'transit-alert', source: 'ferries-swartz-bay', basis: 'observed', title: `${hm(at)} sailing, ${trip}: ${off ? 'cancelled' : `left ${late} minutes late`}`, detail: s.statusText ? plain(s.statusText, 240) : undefined, ...AT, place: 'Swartz Bay', t: seen || now, start: at, severity: off ? 2 : 1, expires: now + 20 * MIN, url: r.sourceURL, props: { vessel: s.vesselName || undefined } });
    }
  }
  if (!seen && !Object.keys(props).length) throw new Error('no sailings for Swartz Bay');
  return { entity: { id: 'ferries-swartz-bay:SWB', kind: 'station', source: 'ferries-swartz-bay', basis: 'scheduled', label: 'Swartz Bay ferry terminal', ...AT, t: seen || now, props: { ...props, note: 'Unofficial. Check bcferries.com before you travel', url: 'https://www.bcferries.com/current-conditions' } }, events };
}

export default defineAdapter({
  id: 'ferries-swartz-bay',
  intervalMs: 3 * MIN,
  staleAfterMs: 20 * MIN,
  async poll(ctx) {
    const d = await ctx.json<{ routes?: Route[] }>(API); if (!Array.isArray(d?.routes)) throw new Error('BC Ferries: no list of routes');
    const { entity, events } = terminal(d.routes, Date.now()); ctx.setEntities([entity]); ctx.setEvents(events);
  },
});
