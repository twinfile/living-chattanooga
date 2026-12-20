import type { Basis } from '../../../../shared/model.ts';
import type { AdapterContext } from '../../../../server/src/core/adapter.ts';
import { tripUpdates, gtfsRoutes } from '../../../../server/src/adapters/transit/_gtfs.ts';
import { GTFS, TRIP_UPDATES, type CachedTrips } from './trip-updates.ts';

export interface Prediction { route: string; name: string; color: string; headsign: string; dir: number; minutes: number | null; t: number | null; status: string; vehicle?: string; basis: Basis }

async function feed(ctx: AdapterContext): Promise<CachedTrips> {
  const hit = ctx.cacheGet<CachedTrips>('trips');
  if (hit && Date.now() - hit.t < 25e3) return hit;
  const d = tripUpdates(await ctx.buffer(TRIP_UPDATES, { timeoutMs: 12000 }));
  const routes = ctx.cacheGet<CachedTrips>('trips')?.routes ?? await ctx.buffer(GTFS, { timeoutMs: 60000 }).then(gtfsRoutes).catch(() => ({}));
  const next = { t: d.t ?? Date.now(), trips: d.trips, routes };
  ctx.cacheSet('trips', next, 90e3);
  return next;
}

/** Next CARTA arrivals at one GTFS stop. */
export async function stopPredictions(ctx: AdapterContext, stopId: string, limit = 24): Promise<Prediction[]> {
  if (!/^[\w.-]{1,40}$/.test(stopId)) throw new Error('bad stop id');
  const { trips, routes } = await feed(ctx), now = Date.now(), out: Prediction[] = [];
  for (const trip of trips) {
    for (const s of trip.stops) {
      if (s.stop !== stopId || s.t == null || s.t < now - 45e3) continue;
      const r = trip.route ? routes[trip.route] : undefined, late = s.delay != null ? Math.round(s.delay / 60) : 0;
      out.push({
        route: trip.route ?? '', name: r?.short || r?.name || trip.route || 'CARTA', color: r?.color ?? '#e0a526',
        headsign: r?.name || r?.short || trip.route || 'CARTA', dir: trip.dir ?? 0,
        minutes: Math.max(0, Math.round((s.t - now) / 60e3)), t: s.t,
        status: late >= 3 ? `${late} min late` : late <= -3 ? `${-late} min early` : 'On time',
        vehicle: trip.vehicle, basis: 'estimated',
      });
    }
  }
  return out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0)).slice(0, limit);
}

export const PREDICTIONS = { adapter: 'carta-trip-updates', run: (ctx: AdapterContext, stop: string) => stopPredictions(ctx, stop) };
