import { defineAdapter, distM, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Who builds in Victoria: startups, companies and the groups that back them, from the list UVEC keeps for uvec.ca/map. A place
 * added or corrected there appears here within the hour. Those with no public address are left off the map.
 */
const LIST = 'https://www.uvec.ca/data/companies.json';
export interface Place { id: string; name: string; category: string; sector?: string; blurb?: string; website?: string | null; address?: string | null; lat?: number | null; lng?: number | null }
const LAYER: Record<string, [layer: string, what: string]> = { startup: ['startups', 'Startup'], company: ['companies', 'Company'], support: ['founder-support', 'Support for founders'] };

export function places(list: Place[], now: number): Entity[] {
  const on = list.filter((p) => p.id && p.name && LAYER[p.category] && typeof p.lat === 'number' && typeof p.lng === 'number' && inBounds(p.lat, p.lng)), out: Entity[] = [];
  for (const p of on) {
    const near = on.filter((q) => distM(p.lat!, p.lng!, q.lat!, q.lng!) < 8), k = near.indexOf(p), [layer, what] = LAYER[p.category];
    // several at one address stand in a ring about 10 m across, so that each can be seen and clicked
    const a = (k / near.length) * 2 * Math.PI, r = near.length > 1 ? 9 : 0, lat = p.lat! + (r * Math.cos(a)) / 111200, lon = p.lng! + (r * Math.sin(a)) / (111320 * Math.cos((p.lat! * Math.PI) / 180));
    out.push({
      id: 'uvec-places:' + p.id, kind: 'venue', source: 'uvec-places', basis: 'observed', label: plain(p.name, 80), lat, lon, t: now,
      props: { venue: 'uvec-' + p.id, layer, about: p.blurb ? plain(p.blurb, 220) : undefined, kind: p.sector ? `${what}, ${p.sector.toLowerCase()}` : what, group: p.category, sector: p.sector, address: p.address ? plain(p.address, 100) : undefined, ...(near.length > 1 ? { 'Same address': near.filter((q) => q !== p).map((q) => q.name).join(', ') } : {}), url: p.website && /^https:\/\//.test(p.website) ? p.website : undefined },
    });
  }
  return out;
}

export default defineAdapter({
  id: 'uvec-places',
  intervalMs: 3600e3,
  staleAfterMs: 26 * 3600e3,
  async poll(ctx) {
    const l = places(await ctx.json<Place[]>(LIST), Date.now()); if (l.length < 20) throw new Error(`UVEC's list has only ${l.length} places on the map`);
    ctx.setEntities(l);
  },
});
