import { defineAdapter, localDate, localTime } from '../../../../server/src/core/adapter.ts';
import { CENTER, type CityEvent } from '../../../../shared/model.ts';

type Holiday = { date: string; localName?: string; name: string; global?: boolean; counties?: string[] | null; types?: string[] };

const local = (h: Holiday) => {
  if (h.global && (h.types ?? []).includes('Public')) return true;
  const counties = h.counties ?? [];
  return counties.includes('US-TN') || counties.includes('US-GA');
};

/** US public holidays that apply in Tennessee or Georgia, from Nager.Date. */
export default defineAdapter({
  id: 'us-holidays',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const year = +localDate().slice(0, 4);
    const rows = (await Promise.all([year, year + 1].map((y) => ctx.json<Holiday[]>(`https://date.nager.at/api/v3/PublicHolidays/${y}/US`)))).flat();
    const now = Date.now(), out: CityEvent[] = [], seen = new Set<string>();
    for (const h of rows) {
      const title = h.localName || h.name, key = h.date + ':' + title;
      if (!local(h) || seen.has(key)) continue; seen.add(key);
      const start = localTime(`${h.date} 00:00`);
      if (!start || start < now - 864e5 || start > now + 400 * 864e5) continue;
      out.push({
        id: 'us-holidays:' + key, kind: 'community', source: 'us-holidays', title,
        detail: (h.types ?? []).join(', ') || undefined,
        lat: CENTER.lat, lon: CENTER.lon, t: now, start, end: start + 864e5 - 1,
        severity: 0, basis: 'scheduled', url: 'https://date.nager.at/', expires: start + 864e5,
        props: { types: h.types ?? [], allDay: true },
      });
    }
    ctx.setEvents(out);
  },
});
