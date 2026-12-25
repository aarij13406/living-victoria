import type { Rule } from '../../server/src/intel/engine.ts';

/** What is worth saying about Victoria right now, across its sources. Each says what was measured; a guess is marked as one. */
const HARBOUR = { lat: 48.424, lon: -123.371 }, SWARTZ = { lat: 48.6888, lon: -123.4108 };
const from = (d: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((((d % 360) + 360) % 360) / 45) % 8];

export const RULES: Rule[] = [
  { id: 'wind', run(c) {
    const w = c.env('weather'), v = Math.round((w?.windMps ?? 0) * 3.6), g = Math.round((w?.gustMps ?? 0) * 3.6); if (v < 35 && g < 55) return;
    c.emit({ id: 'wind', kind: 'weather', text: `Strong wind: ${v} km/h${typeof w.windDir === 'number' ? ` from the ${from(w.windDir)}` : ''}${g > v ? `, gusting to ${g}` : ''}.`, certainty: 'observed', weight: g >= 70 ? 0.9 : 0.7, sources: ['weather-now'] });
  } },
  { id: 'ferry-wind', run(c) {
    const l = c.events('transit-alert').filter((e) => e.source === 'ferries-swartz-bay' && e.severity >= 2), w = c.env('weather'), v = Math.round((w?.windMps ?? 0) * 3.6), g = Math.round((w?.gustMps ?? 0) * 3.6); if (!l.length) return;
    const n = `${l.length} ${l.length === 1 ? 'sailing' : 'sailings'} at Swartz Bay ${l.length === 1 ? 'is' : 'are'} cancelled`;
    if (Math.max(v, g) >= 50) c.emit({ id: 'ferry', kind: 'transit', text: `${n} while the wind reaches ${Math.max(v, g)} km/h.`, certainty: 'correlation', ...SWARTZ, weight: 0.95, evidence: l, sources: ['weather-now'] });
    else c.emit({ id: 'ferry', kind: 'transit', text: `${n}.`, certainty: 'observed', ...SWARTZ, weight: 0.85, evidence: l });
  } },
  { id: 'tide', run(c) {
    const t = c.env('tide'), n = (t?.next as { t: number; m: number; high: boolean }[] | undefined)?.find((x) => x.t > c.now); if (!n) return; const min = Math.round((n.t - c.now) / 60e3); if (min > 45) return;
    c.emit({ id: 'tide', kind: 'harbor', text: `${n.high ? 'High' : 'Low'} water in Victoria Harbour is predicted in ${min} ${min === 1 ? 'minute' : 'minutes'}, at ${n.m.toFixed(1)} m.`, certainty: 'observed', ...HARBOUR, weight: 0.5, evidence: c.entities('gauge').filter((e) => e.source === 'tide-victoria') });
  } },
  { id: 'surge', run(c) {
    // a level above the highest predicted water of the day ahead: weather is holding the sea up
    const t = c.env('tide'), top = Math.max(...((t?.next as { m: number }[] | undefined) ?? []).map((x) => x.m)); if (!Number.isFinite(top) || !(t.levelM > top + 0.25)) return;
    c.emit({ id: 'surge', kind: 'harbor', text: `The harbour stands ${Math.round((t.levelM - top) * 100)} cm above the highest water predicted next. Low air pressure or wind may be holding it up.`, certainty: 'inferred', ...HARBOUR, weight: 0.8, evidence: c.entities('gauge').filter((e) => e.source === 'tide-victoria') });
  } },
  { id: 'air', run(c) {
    const e = c.entities('sensor').filter((x) => x.source === 'air-quality-health').map((x) => ({ x, v: (x.props.readings as { value: number }[] | undefined)?.[0]?.value ?? 0 })).sort((a, b) => b.v - a.v)[0]; if (!e || e.v < 4) return;
    c.emit({ id: 'air', kind: 'air-quality', text: `The Air Quality Health Index is ${e.v}: ${String(e.x.props.risk).toLowerCase()} risk.`, certainty: 'observed', lat: e.x.lat, lon: e.x.lon, weight: e.v >= 7 ? 0.95 : 0.75, evidence: [e.x] });
  } },
];
