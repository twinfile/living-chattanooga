import { arcgisFeatures, SOURCES } from '@twinfile/feeds';
import { defineAdapter, ts, plain } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type CityEvent } from '../../../../shared/model.ts';

/** TDOT SmartWay incidents and operations in the city bounds. Cameras need a separate video agreement. */
export default defineAdapter({
  id: 'tdot-events',
  intervalMs: 3 * 60e3,
  async poll(ctx) {
    const rows = await arcgisFeatures({ source: 'tdot', bounds: BOUNDS, timeoutMs: 30_000 });
    const now = Date.now(), out: CityEvent[] = [];
    for (const f of rows) {
      const a = f.attributes, start = ts(a.START_DATE as string | number | undefined), end = ts(a.END_DATE as string | number | undefined);
      if (!a.ID) continue;
      if (end && end < now) continue;
      const closed = a.HAS_CLOSURE === 1 || a.HAS_CLOSURE === '1';
      out.push({
        id: 'tdot-events:' + a.ID, kind: closed ? 'road-closure' : 'traffic', source: 'tdot-events',
        title: plain(`${a.EVENT_SUBTYPE || a.EVENT_TYPE || 'Road event'}${a.CD_ROAD_NAMES ? ' on ' + a.CD_ROAD_NAMES : ''}${a.CD_DIRECTION ? ' ' + a.CD_DIRECTION : ''}`, 120),
        detail: plain(String(a.DESCRIPTION ?? ''), 400) || undefined, lat: f.lat, lon: f.lon, place: a.COUNTY_NAME ? String(a.COUNTY_NAME) : undefined, t: ts(a.REVISED_DATE as string | number | undefined) ?? start ?? now,
        start, end, severity: closed ? 2 : 1, basis: 'observed', url: SOURCES.tdot.citation.url, props: { type: a.EVENT_TYPE, subtype: a.EVENT_SUBTYPE, closure: closed },
      });
    }
    ctx.setEvents(out);
  },
});
