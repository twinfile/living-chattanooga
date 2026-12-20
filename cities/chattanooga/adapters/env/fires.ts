import { defineAdapter, csv, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

const FEEDS = [
  'https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_USA_contiguous_and_Hawaii_24h.csv',
  'https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-21-viirs-c2/csv/J2_VIIRS_C2_USA_contiguous_and_Hawaii_24h.csv',
  'https://firms.modaps.eosdis.nasa.gov/data/active_fire/modis-c6.1/csv/MODIS_C6_1_USA_contiguous_and_Hawaii_24h.csv',
];

const keep = (c: string) => {
  const s = c.trim().toLowerCase();
  if (s === 'l' || s === 'low') return false;
  if (s === 'n' || s === 'h' || s === 'nominal' || s === 'high') return true;
  const n = +s; return Number.isFinite(n) ? n >= 30 : false;
};

const when = (date: string, time: string) => {
  const hhmm = time.padStart(4, '0');
  return ts(`${date}T${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}:00Z`);
};

/** NASA FIRMS thermal detections in the last day, clipped to the city. Low-confidence hits are dropped. */
export default defineAdapter({
  id: 'firms-fires',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const texts = await Promise.all(FEEDS.map((u) => ctx.text(u, { timeoutMs: 40000 }).catch(() => '')));
    if (texts.every((t) => t.length < 40)) throw new Error('no FIRMS fire files');
    const now = Date.now(), out: CityEvent[] = [], seen = new Set<string>();
    for (const text of texts) {
      if (text.length < 40) continue;
      for (const r of csv(text)) {
        const lat = +r.latitude, lon = +r.longitude, t = when(r.acq_date, r.acq_time);
        if (!t || now - t > 36 * 3600e3 || !inBounds(lat, lon) || !keep(r.confidence ?? '')) continue;
        const id = `${r.satellite ?? 'sat'}:${lat.toFixed(3)}:${lon.toFixed(3)}:${r.acq_date}:${r.acq_time}`;
        if (seen.has(id)) continue; seen.add(id);
        const frp = +r.frp;
        out.push({
          id: 'firms-fires:' + id, kind: 'fire', source: 'firms-fires',
          title: `Fire detection${Number.isFinite(frp) ? `, ${Math.round(frp)} MW` : ''}`,
          detail: [r.satellite, r.daynight === 'N' ? 'night' : r.daynight === 'D' ? 'day' : '', r.confidence && `confidence ${r.confidence}`].filter(Boolean).join(' · ') || undefined,
          lat, lon, t, severity: Number.isFinite(frp) && frp >= 50 ? 2 : 1, basis: 'observed',
          url: 'https://firms.modaps.eosdis.nasa.gov/', expires: t + 36 * 3600e3,
          props: { satellite: r.satellite, frp: Number.isFinite(frp) ? frp : undefined, confidence: r.confidence },
        });
        if (out.length >= 200) break;
      }
    }
    ctx.setEvents(out);
  },
});
