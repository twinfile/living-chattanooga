import { gtfsRoutes, gtfsStops, SOURCES } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type Entity } from '../../../../shared/model.ts';

/** CARTA stops from the published GTFS. Click a stop for live trip-update arrivals. */
export default defineAdapter({
  id: 'carta-stops',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const [stops, routes] = await Promise.all([
      gtfsStops({ agency: 'carta', bounds: BOUNDS, timeoutMs: 60_000 }),
      gtfsRoutes({ agency: 'carta', timeoutMs: 60_000 }),
    ]);
    const color = Object.values(routes).find((r) => r.color)?.color;
    const out: Entity[] = [], now = Date.now();
    for (const s of stops) {
      if (!/^[\w.-]{1,40}$/.test(s.id)) continue;
      if (s.locationType && s.locationType !== '0') continue;
      out.push({
        id: 'carta-stops:' + s.id, kind: 'station', source: 'carta-stops', label: s.name.replace(/\s+[0-9-]+$/, '') || s.id,
        lat: s.lat, lon: s.lon, t: now, basis: 'scheduled',
        props: { stopId: s.id, color, url: SOURCES.gtfs.agencies.carta?.page },
      });
    }
    if (!out.length) throw new Error('no CARTA stops in bounds');
    ctx.setEntities(out);
  },
});
