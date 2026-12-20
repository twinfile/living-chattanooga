import { gbfsStations } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type Entity } from '../../../../shared/model.ts';

const INFO = 'https://chattanooga.publicbikesystem.net/customer/gbfs/v3.0/station_information';
const STATUS = 'https://chattanooga.publicbikesystem.net/customer/gbfs/v3.0/station_status';

/** Bike Chattanooga docks (GBFS 3.0). */
export default defineAdapter({
  id: 'bike-chattanooga',
  intervalMs: 60e3,
  async poll(ctx) {
    const rows = await gbfsStations({ infoUrl: INFO, statusUrl: STATUS, bounds: BOUNDS, ebikeTypeIds: ['EFIT', 'BOOST', 'ASTRO'] });
    const out: Entity[] = rows.map((row) => {
      const out0 = !row.renting && !row.returning;
      return {
        id: 'bike-chattanooga:' + row.id.replace(/^gbfs:/, ''), kind: 'bikeshare', source: 'bike-chattanooga', label: row.name, lat: row.lat, lon: row.lon, t: row.t, basis: 'observed', expires: Date.now() + 15 * 60e3,
        props: { bikes: row.bikes, ebikes: row.ebikes, docks: row.docks, capacity: row.capacity, status: out0 ? 'Out of service' : !row.renting ? 'Returns only' : !row.returning ? 'Rentals only' : undefined, url: 'https://bikechattanooga.com/' },
      };
    });
    if (!out.length) throw new Error('no Bike Chattanooga stations in feed');
    ctx.setEntities(out);
  },
});
