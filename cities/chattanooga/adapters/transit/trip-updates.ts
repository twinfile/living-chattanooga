import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { tripUpdates, gtfsRoutes, type GtfsRoute, type RtTripUpdate } from '../../../../server/src/adapters/transit/_gtfs.ts';

export const TRIP_UPDATES = 'https://gocarta.s3.us-east-2.amazonaws.com/public/gtfs-rt/TripUpdates.pb';
export const GTFS = 'https://raw.githubusercontent.com/gocarta/gtfs/refs/heads/master/gtfs_current.zip';

export interface CachedTrips { t: number; trips: RtTripUpdate[]; routes: Record<string, GtfsRoute> }

/** Live CARTA arrivals. The map uses vehicle positions; stop clicks read this cache. */
export default defineAdapter({
  id: 'carta-trip-updates',
  intervalMs: 20e3,
  staleAfterMs: 90e3,
  async poll(ctx) {
    const d = tripUpdates(await ctx.buffer(TRIP_UPDATES, { timeoutMs: 12000 }));
    if (!d.trips.length) throw new Error('no CARTA trip updates');
    let routes = ctx.cacheGet<Record<string, GtfsRoute>>('routes');
    if (!routes) {
      routes = await ctx.buffer(GTFS, { timeoutMs: 60000 }).then(gtfsRoutes).catch(() => ({}));
      ctx.cacheSet('routes', routes, 24 * 3600e3);
    }
    ctx.cacheSet('trips', { t: d.t ?? Date.now(), trips: d.trips, routes } satisfies CachedTrips, 90e3);
    ctx.setEvents([]);
  },
});
