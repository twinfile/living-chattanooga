import { defineAdapter, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const BASE = 'https://s3-us-west-1.amazonaws.com/files.airnowtech.org/airnow/today';
const FRESH_MS = 6 * 3600e3;
const KEEP = new Set(['PM2.5', 'PM10', 'OZONE', 'NO2', 'SO2', 'CO']);
const NAME: Record<string, string> = { 'PM2.5': 'PM2.5', PM10: 'PM10', OZONE: 'Ozone', NO2: 'NO2', SO2: 'SO2', CO: 'CO' };
const UNIT: Record<string, string> = { 'UG/M3': 'µg/m³', PPB: 'ppb', PPM: 'ppm' };

export interface AirSite { id: string; name: string; lat: number; lon: number }
export interface AirHour { id: string; name: string; param: string; unit: string; value: number; t: number; agency: string }

/** Site list columns: AQSID, parameter, … status, … lat, lon. One site can appear once per parameter. */
export function parseSites(text: string): Map<string, AirSite> {
  const out = new Map<string, AirSite>();
  for (const line of text.split('\n')) {
    const f = line.split('|');
    if (f.length < 10 || f[4] !== 'Active') continue;
    const lat = +f[8], lon = +f[9];
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inBounds(lat, lon)) continue;
    const id = siteId(f[0]);
    if (!out.has(id)) out.set(id, { id, name: f[3].trim() || id, lat, lon });
  }
  return out;
}

/** Hourly file columns: date, GMT time, AQSID, name, offset, parameter, units, value, agency. */
export function parseHourly(text: string): AirHour[] {
  const out: AirHour[] = [];
  for (const line of text.split('\n')) {
    const f = line.split('|');
    if (f.length < 8 || !KEEP.has(f[5])) continue;
    const t = gmt(f[0], f[1]), value = +f[7];
    if (!t || !Number.isFinite(value)) continue;
    out.push({ id: siteId(f[2]), name: f[3].trim(), param: f[5], unit: UNIT[f[6]] ?? f[6].toLowerCase(), value, t, agency: (f[8] ?? '').trim() });
  }
  return out;
}

export function hourStamp(t: number) {
  const d = new Date(t), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}`;
}

const siteId = (id: string) => id.replace(/^840/, '');
const gmt = (date: string, time: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(date.trim());
  if (!m || !/^\d{2}:\d{2}$/.test(time.trim())) return 0;
  return Date.parse(`20${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}T${time.trim()}:00Z`);
};

async function latestHourly(ctx: AdapterContext) {
  const now = Date.now();
  for (let i = 0; i < 8; i++) {
    try {
      const txt = await ctx.text(`${BASE}/HourlyData_${hourStamp(now - i * 3600e3)}.dat`, { timeoutMs: 40000 });
      if (txt.length > 40) return txt;
    } catch { /* AirNow publishes the current GMT hour a little after it starts */ }
  }
  throw new Error('no AirNow hourly file');
}

/** Local AirNow monitors, from the public hourly files. No key. */
export default defineAdapter({
  id: 'airnow-monitors',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    let sites = ctx.cacheGet<Record<string, AirSite>>('sites');
    if (!sites) {
      sites = Object.fromEntries(parseSites(await ctx.text(`${BASE}/monitoring_site_locations.dat`, { timeoutMs: 60000 })));
      ctx.cacheSet('sites', sites, 7 * 864e5);
    }
    const by = new Map<string, AirHour[]>();
    for (const row of parseHourly(await latestHourly(ctx))) {
      if (Date.now() - row.t > FRESH_MS || !sites[row.id]) continue;
      by.set(row.id, [...(by.get(row.id) ?? []), row]);
    }
    const out: Entity[] = [];
    for (const [id, rows] of by) {
      const site = sites[id], latest = new Map<string, AirHour>();
      for (const r of rows.sort((a, b) => a.t - b.t)) latest.set(r.param, r);
      const v = [...latest.values()], t = Math.max(...v.map((x) => x.t));
      out.push({
        id: 'airnow-monitors:' + id, kind: 'sensor', source: 'airnow-monitors', basis: 'observed',
        label: `Air monitor, ${site.name}`, lat: site.lat, lon: site.lon, t,
        props: {
          readings: readings(v.map((x) => [NAME[x.param] ?? x.param, x.value, x.unit])),
          status: v[0]?.agency || 'EPA AirNow',
          url: 'https://www.airnow.gov/',
        },
      });
    }
    if (!out.length) throw new Error('no current AirNow monitors in bounds');
    ctx.setEntities(out);
  },
});
