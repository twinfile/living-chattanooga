import { fill, riverGauge, SOURCES, waterGauges } from '@twinfile/feeds';
import { defineAdapter, FT } from '../../../../server/src/core/adapter.ts';
import { BOUNDS, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

/** Normal pool on the Chickamauga–Nickajack reach, feet. Scene water uses metres of anomaly, not absolute stage. */
export const POOL_FT = 634;
export const ACTION_FT = 649;
export const MINOR_FT = 651.1;
const AT = { lat: 35.056111, lon: -85.306389 };
const r = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const title = (s: string) => s.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(At|Near|Nr|In|Of|On|To|The|Below|Above)\b/g, (w) => (w === 'Nr' ? 'near' : w.toLowerCase())).replace(/,?\s+(Tn|TN|Ga|GA)$/, '');

const river = defineAdapter({
  id: 'river-chat1',
  intervalMs: 6 * 60e3,
  staleAfterMs: 45 * 60e3,
  async poll(ctx) {
    const rec = await riverGauge({ station: 'CHAT1' });
    const prev = ctx.cacheGet<{ t: number; stage: number }>('prev');
    const rate = prev && rec.t > prev.t ? ((rec.stageFt - prev.stage) * FT) / ((rec.t - prev.t) / 3600e3) : 0;
    ctx.cacheSet('prev', { t: rec.t, stage: rec.stageFt }, 6 * 3600e3);
    const trend = Math.abs(rate) < 0.02 ? 'steady' : rate > 0 ? 'rising' : 'falling';
    const action = rec.actionStageFt || ACTION_FT, minor = rec.floodStageFt || MINOR_FT;
    const value = {
      levelMsl: r((rec.stageFt - POOL_FT) * FT, 3), stageFt: r(rec.stageFt, 2), flowCfs: rec.flowCfs,
      trend, rateMPerH: r(rate, 3), datum: 'gauge ft, anomaly from 634 ft pool', station: 'NOAA CHAT1 Tennessee River at Chattanooga',
      floodStageFt: minor, actionStageFt: action, category: rec.category,
    };
    ctx.env('tide', JSON.parse(JSON.stringify(value)), rec.t);
    ctx.setEntities([{
      id: 'river-chat1:CHAT1', kind: 'gauge', source: 'river-chat1', basis: 'observed', label: 'Tennessee River at Chattanooga', ...AT, t: rec.t,
      props: { readings: readings([['Stage', rec.stageFt, 'ft'], ['Flow', value.flowCfs, 'cfs'], ['Action stage', action, 'ft'], ['Flood stage', minor, 'ft']]), status: `${value.category}, ${trend}`, url: fill(SOURCES.nwps.gaugePage, { station: 'CHAT1' }, false) },
    }]);
    const ev: CityEvent[] = [];
    const sev = rec.stageFt >= (rec.majorStageFt || 655) ? 3 : rec.stageFt >= (rec.moderateStageFt || 653) ? 3 : rec.stageFt >= minor ? 2 : rec.stageFt >= action ? 1 : 0;
    if (sev) ev.push({
      id: 'river-chat1:flood', kind: 'flood', source: 'river-chat1', title: `Tennessee River at Chattanooga is at ${rec.stageFt.toFixed(1)} ft (${value.category})`,
      lat: AT.lat, lon: AT.lon, t: rec.t, severity: sev as 1 | 2 | 3, basis: 'observed', url: fill(SOURCES.nwps.gaugePage, { station: 'CHAT1' }, false), props: { stageFt: rec.stageFt },
    });
    ctx.setEvents(ev);
  },
});

const usgs = defineAdapter({
  id: 'usgs-water',
  intervalMs: 15 * 60e3,
  optional: ['USGS_API_KEY'],
  async poll(ctx) {
    const rows = await waterGauges({ bounds: BOUNDS, apiKey: ctx.secret('USGS_API_KEY'), skipIds: ['USGS-03568000'], timeoutMs: 60_000 });
    const out: Entity[] = rows.map((row) => ({
      id: row.id, kind: 'gauge', source: 'usgs-water', basis: 'observed',
      label: row.name ? title(row.name) : 'USGS ' + row.id.replace('usgs-water:USGS-', ''),
      lat: row.lat, lon: row.lon, t: row.t,
      props: { readings: readings(row.readings.map((x) => [x.param, x.value, x.unit])), status: row.siteType, url: fill(SOURCES.usgsWater.sitePage, { site: row.id.replace('usgs-water:', '') }, false) },
    }));
    if (!out.length) throw new Error('no current USGS readings in bounds');
    ctx.setEntities(out);
  },
});

export default [river, usgs];
