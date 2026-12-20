import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

const INFO = 'https://chattanooga.publicbikesystem.net/customer/gbfs/v3.0/station_information';
const STATUS = 'https://chattanooga.publicbikesystem.net/customer/gbfs/v3.0/station_status';
type Info = [id: string, name: string, lat: number, lon: number, capacity: number];
let info: Info[] | undefined, infoAt = 0;
const label = (n: unknown) => Array.isArray(n) ? String((n.find((x: any) => x.language === 'en') ?? n[0])?.text ?? '') : String(n ?? '');

/** Bike Chattanooga docks (GBFS 3.0). */
export default defineAdapter({
  id: 'bike-chattanooga',
  intervalMs: 60e3,
  async poll(ctx) {
    if (!info || Date.now() - infoAt > 6 * 3600e3) {
      const d = await ctx.json<any>(INFO);
      info = d.data.stations.map((s: any): Info => [s.station_id, label(s.name), s.lat, s.lon, s.capacity ?? 0]); infoAt = Date.now();
    }
    const s = await ctx.json<any>(STATUS), by = new Map<string, any>(s.data.stations.map((x: any) => [x.station_id, x])), feed = ts(s.last_updated) ?? Date.now();
    const out: Entity[] = [];
    for (const [id, name, lat, lon, capacity] of info!) {
      const x = by.get(id); if (!x || !x.is_installed || !lat || !inBounds(lat, lon)) continue;
      const types: any[] = x.vehicle_types_available ?? [];
      const ebikes = types.filter((v) => /EFIT|BOOST|ASTRO/i.test(String(v.vehicle_type_id))).reduce((n, v) => n + (v.count ?? 0), 0);
      const t = ts(x.last_reported) ?? feed, out0 = !x.is_renting && !x.is_returning;
      out.push({
        id: 'bike-chattanooga:' + id, kind: 'bikeshare', source: 'bike-chattanooga', label: name, lat, lon, t, basis: 'observed', expires: Date.now() + 15 * 60e3,
        props: { bikes: x.num_vehicles_available ?? x.num_bikes_available ?? 0, ebikes, docks: x.num_docks_available, capacity, status: out0 ? 'Out of service' : !x.is_renting ? 'Returns only' : !x.is_returning ? 'Rentals only' : undefined, url: 'https://bikechattanooga.com/' },
      });
    }
    if (!out.length) throw new Error('no Bike Chattanooga stations in feed');
    ctx.setEntities(out);
  },
});
