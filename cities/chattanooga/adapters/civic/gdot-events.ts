import { arcgisFeatures, SOURCES } from '@twinfile/feeds';
import { defineAdapter, ts, plain } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type CityEvent } from '../../../../shared/model.ts';

const blocked = (s: unknown) => /b/i.test(String(s ?? ''));

/** GDOT planned and unplanned interruptions on the Georgia side of the city, including Walker, Catoosa and Dade. */
export default defineAdapter({
  id: 'gdot-events',
  intervalMs: 3 * 60e3,
  async poll(ctx) {
    const [planned, live] = await Promise.all([
      arcgisFeatures({ source: 'gdot', layer: 'planned', bounds: BOUNDS, timeoutMs: 30_000 }),
      arcgisFeatures({ source: 'gdot', layer: 'live', bounds: BOUNDS, timeoutMs: 30_000 }),
    ]);
    const now = Date.now(), out: CityEvent[] = [], seen = new Set<string>();
    for (const [rows, scheduled] of [[planned, true], [live, false]] as const) {
      for (const f of rows) {
        const a = f.attributes, start = ts(a.START_TIME as string | number | undefined), end = ts(a.END_TIME as string | number | undefined);
        if (!a.EVENT_ID || seen.has(String(a.EVENT_ID))) continue;
        if (end && end < now) continue;
        seen.add(String(a.EVENT_ID));
        const road = [a.PRIMARY_ROAD, a.CROSS_ROAD && 'at ' + a.CROSS_ROAD].filter(Boolean).join(' ');
        const closed = blocked(a.LANE_BLOCKED);
        out.push({
          id: 'gdot-events:' + a.EVENT_ID, kind: closed ? 'road-closure' : 'traffic', source: 'gdot-events',
          title: plain(`${a.SUBTYPE || a.TYPE || 'Road event'}${road ? ' on ' + road : ''}${a.DIRECTION ? ' ' + a.DIRECTION : ''}`, 120),
          detail: plain(String(a.DESCRIPTION ?? ''), 400) || undefined, lat: f.lat, lon: f.lon, place: a.COUNTY_NAME ? String(a.COUNTY_NAME) : undefined, t: start ?? now, start, end,
          severity: closed ? 2 : 1, basis: scheduled ? 'scheduled' : 'observed', url: SOURCES.gdot.citation.url,
          props: { type: a.TYPE, subtype: a.SUBTYPE, status: a.STATUS, lanes: a.LANE_BLOCKED },
        });
      }
    }
    ctx.setEvents(out);
  },
});
