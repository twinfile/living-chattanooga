import { gtfsRoutes, tripUpdates, type GtfsRoute, type TransitTripUpdate } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';

export interface CachedTrips { t: number; trips: TransitTripUpdate[]; routes: Record<string, GtfsRoute> }

/** Live CARTA arrivals. The map uses vehicle positions; stop clicks read this cache. */
export default defineAdapter({
  id: 'carta-trip-updates',
  intervalMs: 20e3,
  staleAfterMs: 90e3,
  async poll(ctx) {
    const d = await tripUpdates({ agency: 'carta', timeoutMs: 12_000 });
    if (!d.trips.length) throw new Error('no CARTA trip updates');
    let routes = ctx.cacheGet<Record<string, GtfsRoute>>('routes');
    if (!routes) {
      routes = await gtfsRoutes({ agency: 'carta', timeoutMs: 60_000 }).catch(() => ({}));
      ctx.cacheSet('routes', routes, 24 * 3600e3);
    }
    ctx.cacheSet('trips', { t: d.t ?? Date.now(), trips: d.trips, routes } satisfies CachedTrips, 90e3);
    ctx.setEvents([]);
  },
});
