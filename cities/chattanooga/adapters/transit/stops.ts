import { defineAdapter, csv } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { unzip, gtfsRoutes } from '../../../../server/src/adapters/transit/_gtfs.ts';

const GTFS = 'https://raw.githubusercontent.com/gocarta/gtfs/refs/heads/master/gtfs_current.zip';

/** CARTA stops from the published GTFS. Click a stop for live trip-update arrivals. */
export default defineAdapter({
  id: 'carta-stops',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const zip = await ctx.buffer(GTFS, { timeoutMs: 60000 });
    const files = unzip(zip, ['stops.txt']), routes = gtfsRoutes(zip);
    const color = Object.values(routes).find((r) => r.color)?.color;
    const out: Entity[] = [], now = Date.now();
    for (const s of csv(files['stops.txt'] ?? '')) {
      const lat = +s.stop_lat, lon = +s.stop_lon, id = s.stop_id;
      if (!id || !/^[\w.-]{1,40}$/.test(id) || !Number.isFinite(lat) || !Number.isFinite(lon) || !inBounds(lat, lon)) continue;
      if (s.location_type && s.location_type !== '0') continue;
      out.push({
        id: 'carta-stops:' + id, kind: 'station', source: 'carta-stops', label: s.stop_name.replace(/\s+[0-9-]+$/, '') || id,
        lat, lon, t: now, basis: 'scheduled',
        props: { stopId: id, color, url: 'https://www.gocarta.org/' },
      });
    }
    if (!out.length) throw new Error('no CARTA stops in bounds');
    ctx.setEntities(out);
  },
});
