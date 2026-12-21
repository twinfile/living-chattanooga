import { arcgisFeatures } from '@twinfile/feeds';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type CityEvent } from '../../../../shared/model.ts';

/** Recent mapped permits. The public layer has a type, id and point; applicant names are not in it. */
export default defineAdapter({
  id: 'chattanooga-permits',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const rows = await arcgisFeatures({ source: 'chattanoogaPermits', bounds: BOUNDS, timeoutMs: 40_000 });
    const out: CityEvent[] = [];
    for (const f of rows) {
      const a = f.attributes;
      if (!a.recordid) continue;
      const year = Number(a.year) || Number(String(a.recordid).match(/-(\d{2})-/)?.[1] && 2000 + Number(String(a.recordid).match(/-(\d{2})-/)![1]));
      if (year && year < new Date().getFullYear() - 1) continue;
      const kind = String(a.recordtype ?? 'Permit');
      out.push({
        id: 'chattanooga-permits:' + a.recordid, kind: 'permit', source: 'chattanooga-permits', title: `${kind}: ${a.recordid}`,
        detail: [a.council && `Council ${a.council}`, a.zone && `Zone ${a.zone}`].filter(Boolean).join(', ') || undefined,
        lat: f.lat, lon: f.lon, t: Date.now(), severity: /demo|raz/i.test(kind) ? 1 : 0, basis: 'observed', url: a.link ? String(a.link) : undefined, props: { record: a.recordid, type: kind },
      });
    }
    if (!out.length) throw new Error('no current mapped permits in bounds');
    ctx.setEvents(out);
  },
});
