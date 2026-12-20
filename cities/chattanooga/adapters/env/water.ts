import { defineAdapter, ts, FT } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

/** Normal pool on the Chickamauga–Nickajack reach, feet. Scene water uses metres of anomaly, not absolute stage. */
export const POOL_FT = 634;
export const ACTION_FT = 649;
export const MINOR_FT = 651.1;
const AT = { lat: 35.056111, lon: -85.306389 };
const r = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

const river = defineAdapter({
  id: 'river-chat1',
  intervalMs: 6 * 60e3,
  staleAfterMs: 45 * 60e3,
  async poll(ctx) {
    const d = await ctx.json<any>('https://api.water.noaa.gov/nwps/v1/gauges/CHAT1');
    const o = d.status?.observed, t = ts(o?.validTime), stage = Number(o?.primary);
    if (!t || !Number.isFinite(stage) || stage === -999) throw new Error('CHAT1 has no current stage');
    const prev = ctx.cacheGet<{ t: number; stage: number }>('prev');
    const rate = prev && t > prev.t ? ((stage - prev.stage) * FT) / ((t - prev.t) / 3600e3) : 0;
    ctx.cacheSet('prev', { t, stage }, 6 * 3600e3);
    const trend = Math.abs(rate) < 0.02 ? 'steady' : rate > 0 ? 'rising' : 'falling';
    const cats = d.flood?.categories ?? {};
    const action = Number(cats.action?.stage) || ACTION_FT, minor = Number(cats.minor?.stage) || MINOR_FT;
    const value = {
      levelMsl: r((stage - POOL_FT) * FT, 3), stageFt: r(stage, 2), flowCfs: Number.isFinite(+o.secondary) ? Math.round(+o.secondary * 1000) : undefined,
      trend, rateMPerH: r(rate, 3), datum: 'gauge ft, anomaly from 634 ft pool', station: 'NOAA CHAT1 Tennessee River at Chattanooga',
      floodStageFt: minor, actionStageFt: action, category: String(o.floodCategory ?? 'no_flooding').replace(/_/g, ' '),
    };
    ctx.env('tide', JSON.parse(JSON.stringify(value)), t);
    ctx.setEntities([{
      id: 'river-chat1:CHAT1', kind: 'gauge', source: 'river-chat1', basis: 'observed', label: 'Tennessee River at Chattanooga', ...AT, t,
      props: { readings: readings([['Stage', stage, 'ft'], ['Flow', value.flowCfs, 'cfs'], ['Action stage', action, 'ft'], ['Flood stage', minor, 'ft']]), status: `${value.category}, ${trend}`, url: 'https://water.noaa.gov/gauges/CHAT1' },
    }]);
    const ev: CityEvent[] = [];
    const sev = stage >= (Number(cats.major?.stage) || 655) ? 3 : stage >= (Number(cats.moderate?.stage) || 653) ? 3 : stage >= minor ? 2 : stage >= action ? 1 : 0;
    if (sev) ev.push({
      id: 'river-chat1:flood', kind: 'flood', source: 'river-chat1', title: `Tennessee River at Chattanooga is at ${stage.toFixed(1)} ft (${value.category})`,
      lat: AT.lat, lon: AT.lon, t, severity: sev as 1 | 2 | 3, basis: 'observed', url: 'https://water.noaa.gov/gauges/CHAT1', props: { stageFt: stage },
    });
    ctx.setEvents(ev);
  },
});

const PARAM: Record<string, [string, string, (v: number) => number]> = {
  '00060': ['Flow', 'm³/s', (v) => v * 0.0283168], '00065': ['Gauge height', 'm', (v) => v * FT], '00062': ['Reservoir elevation', 'm', (v) => v * FT],
  '63160': ['Elevation', 'm NAVD88', (v) => v * FT], '00010': ['Water', '°C', (v) => v], '00045': ['Rain', 'mm', (v) => v * 25.4],
};
const title = (s: string) => s.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(At|Near|Nr|In|Of|On|To|The|Below|Above)\b/g, (w) => (w === 'Nr' ? 'near' : w.toLowerCase())).replace(/,?\s+(Tn|TN|Ga|GA)$/, '');

const usgs = defineAdapter({
  id: 'usgs-water',
  intervalMs: 15 * 60e3,
  optional: ['USGS_API_KEY'],
  async poll(ctx) {
    const B = 'https://api.waterdata.usgs.gov/ogcapi/v0/collections', bbox = 'bbox=-85.50,34.96,-85.12,35.18', key = ctx.secret('USGS_API_KEY'), headers: Record<string, string> = key ? { 'x-api-key': key } : {};
    const d = await ctx.json(`${B}/latest-continuous/items?f=json&${bbox}&limit=2000`, { headers, timeoutMs: 45000 });
    let names = ctx.cacheGet<Record<string, [string, string]>>('names');
    if (!names) {
      names = {};
      const m = await ctx.json(`${B}/monitoring-locations/items?f=json&${bbox}&limit=5000&properties=monitoring_location_name,site_type&skipGeometry=true`, { headers, timeoutMs: 60000 });
      for (const f of m.features ?? []) names[f.id] = [f.properties.monitoring_location_name, f.properties.site_type];
      ctx.cacheSet('names', names, 30 * 864e5);
    }
    const by = new Map<string, { lat: number; lon: number; t: number; r: [string, number, string][] }>();
    for (const f of d.features ?? []) {
      const p = f.properties, def = PARAM[p.parameter_code], t = ts(p.time), v = p.value == null || p.value === '' ? NaN : +p.value;
      if (!def || !t || Date.now() - t > 12 * 3600e3 || !Number.isFinite(v) || v < -9000 || !f.geometry) continue;
      if (p.monitoring_location_id === 'USGS-03568000') continue; // Tennessee River at Chattanooga: live stage is NOAA CHAT1
      const e: { lat: number; lon: number; t: number; r: [string, number, string][] } = by.get(p.monitoring_location_id) ?? { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], t: 0, r: [] };
      if (!e.r.some((x) => x[0] === def[0])) e.r.push([def[0], def[2](v), def[1]]);
      e.t = Math.max(e.t, t); by.set(p.monitoring_location_id, e);
    }
    const out: Entity[] = [];
    for (const [id, e] of by) {
      const n = names[id]; if (!inBounds(e.lat, e.lon)) continue;
      out.push({ id: 'usgs-water:' + id, kind: 'gauge', source: 'usgs-water', basis: 'observed', label: n ? title(n[0]) : 'USGS ' + id.replace('USGS-', ''), lat: e.lat, lon: e.lon, t: e.t, props: { readings: readings(e.r), status: n?.[1], url: `https://waterdata.usgs.gov/monitoring-location/${id}/` } });
    }
    if (!out.length) throw new Error('no current USGS readings in bounds');
    ctx.setEntities(out);
  },
});

export default [river, usgs];
