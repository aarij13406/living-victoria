import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import model from '../../../../server/src/adapters/env/weather.ts';

/**
 * Victoria's weather as observed, from Environment Canada's city page (hourly, sooner when it changes). The station reports
 * the sky and what is falling in words, so the cloud cover and the rates of rain and snow drawn from them are estimates.
 * When the page has no recent observation, the engine's worldwide model (Open-Meteo) stands in, marked estimated.
 *
 * The reading of the page was written for Living Okanagan (github.com/stmorris13-YLW/living-okanagan, MIT), with thanks.
 */
const PAGE = 'https://api.weather.gc.ca/collections/citypageweather-realtime/items/bc-85?f=json';
type Wx = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'sleet' | 'thunder';

const CLOUD: [RegExp, number][] = [[/^mostly cloudy/, 0.8], [/^partly cloudy|mix of sun/, 0.45], [/^(mainly|mostly) (sunny|clear)/, 0.2], [/^(sunny|clear)/, 0.03], [/^cloudy|overcast/, 1], [/fog|mist|haze|smoke/, 0.6], [/ice crystals|drifting|blowing/, 0.5]];
const WET = /rain|drizzle|snow|flurr|hail|pellet|grain|thunder|storm|shower|sleet/;

/** the station's words → what the scene draws: the condition, how much of the sky is cloud, and mm an hour of rain and of new snow */
export function sky(words: string): { wx?: Wx; cloud?: number; rainMmH?: number; snowMmH?: number; precipMmH?: number } {
  const w = words.trim().toLowerCase(); if (!w) return {};
  const falling = w.replace(/\b(drifting|blowing) snow\b/g, ''), n = /\bheavy\b/.test(falling) ? 2 : /\blight\b|drizzle|grains/.test(falling) ? 0 : 1;
  if (WET.test(falling)) {
    const ice = /freezing|pellet|hail|sleet/.test(falling), snow = /snow|flurr/.test(falling), rain = /\brain|drizzle|thunder|shower/.test(falling.replace(/snow ?shower/g, '')) || ice;
    const rainMmH = rain ? [1, 4, 10][n] : 0, snowMmH = snow ? [5, 15, 30][n] : 0;
    return { wx: /thunder/.test(falling) ? 'thunder' : ice || (snow && rain) ? 'sleet' : snow ? 'snow' : 'rain', cloud: 1, rainMmH, snowMmH, precipMmH: rainMmH + snowMmH / 10 };
  }
  const cloud = CLOUD.find(([re]) => re.test(w))?.[1];
  return { wx: /fog|mist|haze|smoke/.test(w) ? 'fog' : cloud === undefined ? undefined : cloud >= 0.6 ? 'cloudy' : 'clear', cloud, rainMmH: 0, snowMmH: 0, precipMmH: 0 };
}

/** how far one can see, in metres, where the words say it is poor: the page gives no distance */
const sight = (w: string) => (/freezing fog|^fog/i.test(w) ? 800 : /mist|haze|smoke/i.test(w) ? 4000 : undefined);
const num = (v: any): number | undefined => { const n = v?.value?.en; return typeof n === 'number' && Number.isFinite(n) ? n : undefined; };
const r = (v: number | undefined, n = 1) => (v === undefined ? undefined : Math.round(v * 10 ** n) / 10 ** n);

export function weather(page: any, now: number): { t: number; value: Record<string, unknown> } {
  const c = page?.properties?.currentConditions, t = Date.parse(c?.timestamp?.en ?? '');
  if (!Number.isFinite(t) || now - t > 3 * 3600e3) throw new Error('no recent observation from Victoria');
  const kmh = c.wind?.speed?.value?.en === 'calm' ? 0 : num(c.wind?.speed), tempC = num(c.temperature), words = String(c.condition?.en ?? ''), kPa = num(c.pressure), gust = num(c.wind?.gust);
  const out = {
    tempC: r(tempC), feelsC: r(num(c.windChill) ?? num(c.humidex) ?? tempC), dewC: r(num(c.dewpoint)), humidity: r(num(c.relativeHumidity), 0),
    windMps: r(kmh === undefined ? undefined : kmh / 3.6), windDir: r(num(c.wind?.bearing), 0), gustMps: r(gust === undefined ? undefined : gust / 3.6), pressureHpa: r(kPa === undefined ? undefined : kPa * 10),
    visibilityM: sight(words), ...sky(words),
    text: words || undefined, sources: ['Environment Canada, Victoria'],
  };
  return { t, value: Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) };
}

export default defineAdapter({
  id: 'weather-now',
  intervalMs: 10 * 60e3,
  staleAfterMs: 150 * 60e3,
  async poll(ctx) {
    try {
      const page = await ctx.json<any>(PAGE), name = String(page?.properties?.name?.en ?? '');
      if (name && !/victoria/i.test(name)) throw new Error(`the page is for ${name}, not Victoria`);
      const w = weather(page, Date.now()); if (w.value.cloud === undefined) throw new Error('the page has no words for the sky');
      ctx.env('weather', w.value, w.t, 'observed');
    } catch (e) { ctx.log(`Environment Canada: ${(e as Error).message}; using the model`); await model.poll!(ctx); }
  },
});
