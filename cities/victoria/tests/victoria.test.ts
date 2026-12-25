import { describe, expect, it } from 'vitest';
import { level, turns } from '../adapters/water/tide.ts';
import { clock, terminal } from '../adapters/transit/ferries.ts';
import { weather } from '../adapters/env/weather.ts';
import { places } from '../adapters/uvec/places.ts';
import { events } from '../adapters/uvec/events.ts';
import { LAYERS, layerOfEntity, layerOfEvent } from '../../../web/src/live/layers.ts';
import { fireEvents, fromOutlines } from '../adapters/env/wildfires.ts';
import { RULES } from '../rules.ts';

const NOW = Date.parse('2026-12-25T20:06:00Z');
describe('the tide', () => {
  const row = (min: number, value: number) => ({ eventDate: new Date(NOW - min * 60e3).toISOString(), value });
  it('gives the newest level and its way', () => { expect(level([row(0, 3.32), row(30, 3.2), row(60, 3.1)])).toMatchObject({ m: 3.32, trend: 'rising', t: NOW }); expect(level([row(0, 3.32), row(40, 3.32)]).trend).toBe('slack'); expect(() => level([])).toThrow(); });
  it('tells high water from low', () => { expect(turns([row(0, 3.1), row(-300, 1.2), row(-700, 2.6)]).map((x) => x.high)).toEqual([true, false, true]); });
});
describe('sailings', () => {
  const route = (o: object, sailings: object[]) => ({ fromTerminalCode: 'SWB', toTerminalCode: 'TSA', serviceDate: '2026-12-25', dataStatus: 'available', observedAt: '2026-12-25T20:05:00Z', sailings, ...o }) as any;
  it('reads a clock time on a day in Victoria, which keeps UTC-7 all year since 2026', () => { expect(clock('2026-12-25', '1:00 pm')).toBe(Date.parse('2026-12-25T13:00:00-07:00')); expect(clock('2026-12-25', '12:15 am')).toBeLessThan(clock('2026-12-25', '1:00 am')!); expect(clock('2026-12-25', 'soon')).toBeUndefined(); });
  it('lists what is next, says how full only when that is known, and reports a cancelled or late one', () => {
    const at = (m: number) => new Date(NOW + m * 60e3).toLocaleTimeString('en-US', { timeZone: 'America/Fort_Nelson', hour: 'numeric', minute: '2-digit' });
    const { entity, events } = terminal([route({}, [{ scheduledTime: at(-60), actualDepartureTime: at(-35), vesselName: 'Spirit of British Columbia' }, { scheduledTime: at(60), fill: 0, capacityKnown: false }, { scheduledTime: at(120), fill: 62, capacityKnown: true }, { scheduledTime: at(180), status: 'cancelled' }]), route({ fromTerminalCode: 'HSB', toTerminalCode: 'NAN' }, [])], NOW);
    expect(String(entity.props['To Tsawwassen'])).toMatch(/^[^%]*; .*62% full$/); expect(events.map((e) => e.severity).sort()).toEqual([1, 2]); expect(events.find((e) => e.severity === 1)!.title).toContain('25 minutes late');
  });
  it('fails plainly when there is nothing for Swartz Bay', () => { expect(() => terminal([], NOW)).toThrow(/Swartz Bay/); });
});
describe('the weather', () => {
  it('is read from the city page', () => { const w = weather({ properties: { currentConditions: { timestamp: { en: '2026-12-25T20:00:00Z' }, condition: { en: 'Light Rain' }, temperature: { value: { en: 7.1 } }, wind: { speed: { value: { en: 18 } }, bearing: { value: { en: 135 } } } } } }, NOW); expect(w.value).toMatchObject({ tempC: 7.1, windMps: 5, windDir: 135, wx: 'rain', cloud: 1 }); });
  it('is not taken from an old page', () => { expect(() => weather({ properties: { currentConditions: { timestamp: { en: '2026-12-25T10:00:00Z' } } } }, NOW)).toThrow(); });
});
describe('what the city notices', () => {
  const run = (env: Record<string, any>, events: any[] = []) => { const out: any[] = []; for (const r of RULES) r.run({ now: NOW, env: (k: string) => env[k], events: () => events, entities: () => [], emit: (o: any) => out.push(o) } as any); return out; };
  it('says nothing on a calm day with no data', () => { expect(run({})).toEqual([]); });
  it('calls the sea high only against the highest tide predicted, not just the next', () => { expect(run({ tide: { levelM: 3.3, top: 3.2, next: [] } })).toEqual([]); expect(run({ tide: { levelM: 3.6, top: 3.2, next: [] } })[0]).toMatchObject({ id: 'surge', certainty: 'inferred' }); });
  it('sets a cancelled sailing beside the wind without claiming a cause', () => { const o = run({ weather: { windMps: 15, gustMps: 22, windDir: 130 } }, [{ id: 'a', source: 'ferries-swartz-bay', severity: 2 }]); expect(o.find((x) => x.id === 'ferry')).toMatchObject({ certainty: 'correlation' }); });
});
describe('who builds here', () => {
  const p = (id: string, category: string, lat: number | null, lng: number | null) => ({ id, name: id, category, sector: 'Ocean tech', blurb: 'Makes things.', website: 'https://example.org/', address: '1 Fort St, Victoria, BC', lat, lng });
  it('puts each place on its layer, apart from its neighbours, and leaves off what has no address', () => {
    const l = places([p('a', 'startup', 48.4247, -123.3634), p('b', 'support', 48.4247, -123.3634), p('c', 'company', null, null), p('d', 'other', 48.42, -123.36)], NOW); expect(l.map((e) => layerOfEntity(e)?.name)).toEqual(['Startups', 'Help for founders']);
    expect(l[0].lat).not.toBe(l[1].lat); expect(l[0].props['Same address']).toBe('b');
  });
  const ics = (start: string) => `BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:${start}\nDTEND:20261226T040000Z\nUID:evt-1@x\nSUMMARY:Founders night\nDESCRIPTION:Up-to-date information at: https://luma.com/abc\\n\nLOCATION:Glitch\\, 757 Yates St\nGEO:48.4259;-123.3\n 629\nEND:VEVENT\nEND:VCALENDAR`;
  it('shows what is ahead on the calendar where it happens, and not what is over', () => { const [e] = events(ics('20261226T020000Z'), NOW); expect(e).toMatchObject({ title: 'Founders night', lat: 48.4259, lon: -123.3629, url: 'https://luma.com/abc', severity: 1 }); expect(layerOfEvent(e)?.id).toBe('uvec-events'); expect(events(ics('20261226T020000Z'), NOW + 10 * 3600e3)).toEqual([]); });
  it('lists its own layers first', () => { expect(LAYERS.slice(0, 4).map((l) => l.group)).toEqual(Array(4).fill('Who builds here')); });
});
describe('wildfires', () => {
  it('are still placed when only their outlines are served', () => { const f = { geometry: { type: 'Polygon', coordinates: [[[-123.5, 48.5], [-123.4, 48.5], [-123.4, 48.6], [-123.5, 48.6], [-123.5, 48.5]]] }, properties: { FIRE_NUMBER: 'V1', FIRE_STATUS: 'Being Held', FIRE_SIZE_HECTARES: 12 } }; const [e] = fireEvents(fromOutlines([f]), [f], NOW); expect(e).toMatchObject({ severity: 2 }); expect(e.detail).toContain('12 hectares'); expect(e.lat).toBeCloseTo(48.54, 1); });
});
