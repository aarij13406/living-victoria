import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * The tide in Victoria Harbour, from the Canadian Hydrographic Service's gauge (station 07120): a level each minute, and the
 * predicted high and low waters. The scene's water rises and falls with `levelMsl`. Not for navigation.
 */
const STATION = '5cebf1df3d0f4a073c4bbd1e', AT = { lat: 48.424363, lon: -123.370828 }, MIN = 60e3, H = 60 * MIN;
/** Levels come in metres above chart datum. Mean water level stands 1.88 m above it here (the station's own list of heights). */
export const MEAN = 1.88;
export interface Row { eventDate: string; value: number }
export interface Turn { t: number; m: number; high: boolean }
const url = (code: string, from: number, to: number) => `https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/${STATION}/data?time-series-code=${code}&from=${new Date(from).toISOString().slice(0, 19)}Z&to=${new Date(to).toISOString().slice(0, 19)}Z`;
const clean = (l: Row[]) => (Array.isArray(l) ? l : []).map((r) => ({ t: Date.parse(r.eventDate), v: r.value })).filter((r) => Number.isFinite(r.t) && Number.isFinite(r.v)).sort((a, b) => a.t - b.t);

/** the newest level, and which way it has gone over the half hour before it */
export function level(rows: Row[]) {
  const l = clean(rows), last = l.at(-1); if (!last) throw new Error('no water level');
  const was = [...l].reverse().find((r) => last.t - r.t >= 30 * MIN), rate = was ? (last.v - was.v) / ((last.t - was.t) / H) : 0;
  return { t: last.t, m: last.v, rate, trend: Math.abs(rate) < 0.05 ? 'slack' : rate > 0 ? 'rising' : 'falling' };
}
/** the predicted turns of the tide: each is a high or a low water by its neighbour */
export function turns(rows: Row[]): Turn[] {
  const l = clean(rows); return l.length < 2 ? [] : l.map((r, i) => ({ t: r.t, m: r.v, high: i ? r.v > l[i - 1].v : r.v > l[1].v }));
}

export default defineAdapter({
  id: 'tide-victoria',
  intervalMs: 5 * MIN,
  staleAfterMs: 45 * MIN,
  async poll(ctx) {
    // rounded to the hour, so the predictions are asked for by the same address and can be answered from a cache
    const now = Date.now(), hour = Math.floor(now / H) * H;
    const [obs, hilo] = await Promise.allSettled([ctx.json<Row[]>(url('wlo', now - 2 * H, now)), ctx.json<Row[]>(url('wlp-hilo', hour - 12 * H, hour + 36 * H))]);
    if (obs.status === 'rejected') throw obs.reason;
    const l = level(obs.value), all = hilo.status === 'fulfilled' ? turns(hilo.value) : [], next = all.filter((x) => x.t > now), high = next.find((x) => x.high), low = next.find((x) => !x.high);
    ctx.env('tide', { levelMsl: +(l.m - MEAN).toFixed(2), levelM: +l.m.toFixed(2), trend: l.trend, rateMPerH: +l.rate.toFixed(2), datum: 'chart datum', station: 'CHS 07120 Victoria Harbour', next: next.slice(0, 4), ...(all.length ? { top: Math.max(...all.map((x) => x.m)) } : {}) }, l.t);
    const at = (x: Turn) => `${new Date(x.t).toLocaleTimeString('en-CA', { timeZone: CITY.tz, hour: 'numeric', minute: '2-digit' })}, ${x.m.toFixed(1)} m`;
    ctx.setEntities([{
      id: 'tide-victoria:07120', kind: 'gauge', source: 'tide-victoria', basis: 'observed', label: 'Victoria Harbour tide gauge', ...AT, t: l.t,
      props: { readings: readings([['Water level', l.m, 'm above chart datum'], ['Change', l.rate, 'm an hour']]), status: l.trend, ...(high ? { 'Next high water (predicted)': at(high) } : {}), ...(low ? { 'Next low water (predicted)': at(low) } : {}), url: 'https://www.tides.gc.ca/en/stations/07120' },
    }]);
  },
});
