import { defineAdapter, ts, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

const BASE = 'https://enterprisegis.dot.ga.gov/hosting/rest/services/GeoPI/EOC_TRAFFIC_LAYERS/MapServer';
const Q = 'query?where=1%3D1&geometry=-85.50,34.96,-85.12,35.18&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=EVENT_ID,TYPE,SUBTYPE,STATUS,PRIMARY_ROAD,CROSS_ROAD,DIRECTION,START_TIME,END_TIME,DESCRIPTION,LANE_BLOCKED,COUNTY_NAME&returnGeometry=true&outSR=4326&f=json';

const blocked = (s: unknown) => /b/i.test(String(s ?? ''));

/** GDOT planned and unplanned interruptions on the Georgia side of the city, including Walker, Catoosa and Dade. */
export default defineAdapter({
  id: 'gdot-events',
  intervalMs: 3 * 60e3,
  async poll(ctx) {
    const [planned, live] = await Promise.all([
      ctx.json<any>(`${BASE}/0/${Q}`, { timeoutMs: 30000 }),
      ctx.json<any>(`${BASE}/1/${Q}`, { timeoutMs: 30000 }),
    ]);
    if (planned.error || live.error) throw new Error((planned.error ?? live.error).message ?? 'GDOT events query failed');
    const now = Date.now(), out: CityEvent[] = [], seen = new Set<string>();
    for (const [rows, scheduled] of [[planned.features ?? [], true], [live.features ?? [], false]] as const) {
      for (const f of rows) {
        const a = f.attributes ?? {}, g = f.geometry, lat = g?.y, lon = g?.x, start = ts(a.START_TIME), end = ts(a.END_TIME);
        if (lat == null || lon == null || !inBounds(lat, lon) || !a.EVENT_ID || seen.has(String(a.EVENT_ID))) continue;
        if (end && end < now) continue;
        seen.add(String(a.EVENT_ID));
        const road = [a.PRIMARY_ROAD, a.CROSS_ROAD && 'at ' + a.CROSS_ROAD].filter(Boolean).join(' ');
        const closed = blocked(a.LANE_BLOCKED);
        out.push({
          id: 'gdot-events:' + a.EVENT_ID, kind: closed ? 'road-closure' : 'traffic', source: 'gdot-events',
          title: plain(`${a.SUBTYPE || a.TYPE || 'Road event'}${road ? ' on ' + road : ''}${a.DIRECTION ? ' ' + a.DIRECTION : ''}`, 120),
          detail: plain(a.DESCRIPTION, 400) || undefined, lat, lon, place: a.COUNTY_NAME, t: start ?? now, start, end,
          severity: closed ? 2 : 1, basis: scheduled ? 'scheduled' : 'observed', url: 'https://www.511ga.org/',
          props: { type: a.TYPE, subtype: a.SUBTYPE, status: a.STATUS, lanes: a.LANE_BLOCKED },
        });
      }
    }
    ctx.setEvents(out);
  },
});
