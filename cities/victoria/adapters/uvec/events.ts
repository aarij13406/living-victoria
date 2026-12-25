import { defineAdapter, ical, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

/** What is coming up on the UVEC calendar, at the place it happens: UVEC's own events and others it lists. */
const ICS = 'https://www.uvec.ca/luma.ics', CALENDAR = 'https://luma.com/uvec', H = 3600e3;
/** the ends of long lines joined, and each event's GEO beside it: the shared reader leaves that out */
export function calendar(text: string) {
  const geo = new Map<string, [number, number]>();
  for (const e of text.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1)) { const uid = /^UID:(.*)$/m.exec(e)?.[1].trim(), g = /^GEO:([-\d.]+);([-\d.]+)/m.exec(e); if (uid && g) geo.set(uid, [+g[1], +g[2]]); }
  return ical(text).map((e) => ({ ...e, uid: e.uid.trim(), at: geo.get(e.uid.trim()), page: /https:\/\/(?:lu\.ma|luma\.com)\/[\w-]+/.exec(e.description)?.[0] }));
}
export function events(text: string, now: number): CityEvent[] {
  return calendar(text).filter((e) => e.uid && e.summary && e.start && (e.end ?? e.start + 3 * H) > now - H && e.start < now + 120 * 24 * H).map((e) => ({
    id: 'uvec-events:' + e.uid, kind: 'community', source: 'uvec-events', basis: 'scheduled', title: plain(e.summary, 110), ...(e.at && inBounds(...e.at) ? { lat: e.at[0], lon: e.at[1] } : {}),
    place: e.location && !/^https?:/.test(e.location) ? plain(e.location.replace(/, (?:Victoria, )?BC .*$/, ''), 90) : undefined, t: now, start: e.start, end: e.end, severity: e.start! < now + 48 * H ? 1 : 0, url: e.page ?? CALENDAR, expires: (e.end ?? e.start! + 3 * H) + H, props: { layer: 'uvec-events' },
  } as CityEvent));
}

export default defineAdapter({
  id: 'uvec-events',
  intervalMs: 30 * 60e3,
  staleAfterMs: 12 * H,
  async poll(ctx) { const t = await ctx.text(ICS); if (!t.includes('BEGIN:VCALENDAR')) throw new Error('the UVEC calendar is not a calendar'); ctx.setEvents(events(t, Date.now())); },
});
