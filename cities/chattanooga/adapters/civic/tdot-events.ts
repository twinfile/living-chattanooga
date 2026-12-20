import { defineAdapter, ts, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

const URL = 'https://spatial.tdot.tn.gov/ArcGIS/rest/services/Smartway/Smartway_Events/FeatureServer/0/query?where=1%3D1&geometry=-85.50,34.96,-85.12,35.18&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=ID,START_DATE,END_DATE,EVENT_TYPE,EVENT_SUBTYPE,DESCRIPTION,HAS_CLOSURE,CD_ROAD_NAMES,CD_DIRECTION,COUNTY_NAME&returnGeometry=true&outSR=4326&f=json';

/** TDOT SmartWay incidents and operations in the city bounds. Cameras need a separate video agreement. */
export default defineAdapter({
  id: 'tdot-events',
  intervalMs: 3 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any>(URL, { timeoutMs: 30000 });
    if (d.error) throw new Error(d.error.message ?? 'TDOT events query failed');
    const now = Date.now(), out: CityEvent[] = [];
    for (const f of d.features ?? []) {
      const a = f.attributes ?? {}, g = f.geometry, lat = g?.y, lon = g?.x, start = ts(a.START_DATE), end = ts(a.END_DATE);
      if (lat == null || lon == null || !inBounds(lat, lon) || !a.ID) continue;
      if (end && end < now) continue;
      const closed = a.HAS_CLOSURE === 1 || a.HAS_CLOSURE === '1';
      out.push({
        id: 'tdot-events:' + a.ID, kind: closed ? 'road-closure' : 'traffic', source: 'tdot-events',
        title: plain(`${a.EVENT_SUBTYPE || a.EVENT_TYPE || 'Road event'}${a.CD_ROAD_NAMES ? ' on ' + a.CD_ROAD_NAMES : ''}${a.CD_DIRECTION ? ' ' + a.CD_DIRECTION : ''}`, 120),
        detail: plain(a.DESCRIPTION, 400) || undefined, lat, lon, place: a.COUNTY_NAME, t: ts(a.REVISED_DATE) ?? start ?? now,
        start, end, severity: closed ? 2 : 1, basis: 'observed', url: 'https://smartway.tn.gov/', props: { type: a.EVENT_TYPE, subtype: a.EVENT_SUBTYPE, closure: closed },
      });
    }
    ctx.setEvents(out);
  },
});
