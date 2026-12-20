import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

const URL = 'https://pwgis.chattanooga.gov/server/rest/services/Hosted/Permit_Locations_Public/FeatureServer/0/query?where=1%3D1&outFields=recordid,year,recordtype,council,zone,link&returnGeometry=true&outSR=4326&orderByFields=objectid%20DESC&resultRecordCount=400&f=json';

/** Recent mapped permits. The public layer has a type, id and point; applicant names are not in it. */
export default defineAdapter({
  id: 'chattanooga-permits',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any>(URL, { timeoutMs: 40000 });
    if (d.error) throw new Error(d.error.message ?? 'permit query failed');
    const out: CityEvent[] = [];
    for (const f of d.features ?? []) {
      const a = f.attributes ?? {}, g = f.geometry, lat = g?.y, lon = g?.x;
      if (lat == null || lon == null || !inBounds(lat, lon) || !a.recordid) continue;
      const year = Number(a.year) || Number(String(a.recordid).match(/-(\d{2})-/)?.[1] && 2000 + Number(String(a.recordid).match(/-(\d{2})-/)![1]));
      if (year && year < new Date().getFullYear() - 1) continue;
      const kind = String(a.recordtype ?? 'Permit');
      out.push({
        id: 'chattanooga-permits:' + a.recordid, kind: 'permit', source: 'chattanooga-permits', title: `${kind}: ${a.recordid}`,
        detail: [a.council && `Council ${a.council}`, a.zone && `Zone ${a.zone}`].filter(Boolean).join(', ') || undefined,
        lat, lon, t: Date.now(), severity: /demo|raz/i.test(kind) ? 1 : 0, basis: 'observed', url: a.link || undefined, props: { record: a.recordid, type: kind },
      });
    }
    if (!out.length) throw new Error('no current mapped permits in bounds');
    ctx.setEvents(out);
  },
});
