import { airNowAreas, airQuality, climateHistory, climateNormals, radarAgeMs, radarComposite, weatherForecast } from '@twinfile/feeds';
import { defineAdapter, localDate, localTime } from '../../../../server/src/core/adapter.ts';
import { CENTER } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T;
const forecast = defineAdapter({
  id: 'weather-forecast',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const now = Date.now();
    const rec = await weatherForecast({ at: CENTER, tz: CITY.tz, hours: 48, pastDays: 10, forecastDays: 4 });
    const hourly = rec.hourly.map((h) => clean({
      t: h.t, tempC: h.tempC, cloud: h.cloud, precipMmH: h.precipMmH, snowMmH: h.snowMmH,
      windMps: h.windMps, windDir: h.windDir, wx: h.wx, pop: h.pop,
    }));
    const days = new Map<string, any>();
    for (const day of rec.daily) {
      if (day.date >= localDate(now)) continue;
      days.set(day.date, { date: day.date, minC: day.minC, maxC: day.maxC, precipMm: day.precipMm, snowMm: day.snowMm, source: 'Open-Meteo' });
    }
    let climate: string | undefined;
    try {
      const rows = await climateHistory({ station: 'KBOS', startDate: localDate(now - 10 * 864e5), endDate: localDate(now - 864e5) });
      for (const row of rows) {
        days.set(row.date, { ...days.get(row.date), date: row.date, minC: row.minC, maxC: row.maxC, precipMm: row.precipMm, snowMm: row.snowMm, snowDepthMm: row.snowDepthMm, trace: row.trace, source: 'NWS climate record, Logan' });
      }
      if (rows.length) climate = 'RCC-ACIS KBOS';
    } catch (e: any) { ctx.log('climate record unavailable: ' + e.message); }
    ctx.env('forecast', { hourly, historyDays: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-10), sources: ['Open-Meteo', climate].filter(Boolean) }, rec.t, rec.basis);
  },
});

/** Logan daily normals and records give "today is N° above normal" its baseline. */
const normals = defineAdapter({
  id: 'climate-normals',
  intervalMs: 12 * 3600e3,
  async poll(ctx) {
    const day = localDate();
    const rec = await climateNormals({ station: 'BOSthr 9', date: day, recordsFromYear: 1872, timeoutMs: 40_000 });
    ctx.env('normals', clean({
      date: rec.date, station: 'Boston (NWS climate record since 1872)', highC: rec.highC, lowC: rec.lowC,
      precipMm: rec.precipMm, snowMm: rec.snowMm,
      recordHighC: rec.recordHighC, recordHighYear: rec.recordHighYear, recordLowC: rec.recordLowC, recordLowYear: rec.recordLowYear,
      recordSnowMm: rec.recordSnowMm, recordSnowYear: rec.recordSnowYear,
    }), localTime(day + ' 00:00')!, 'historical');
  },
});

const air = defineAdapter({
  id: 'air-quality',
  intervalMs: 20 * 60e3,
  async poll(ctx) {
    const rec = await airQuality({ at: CENTER, tz: CITY.tz });
    const cat = (a: number) => ['Good', 'Moderate', 'Unhealthy for sensitive groups', 'Unhealthy', 'Very unhealthy', 'Hazardous'][a <= 50 ? 0 : a <= 100 ? 1 : a <= 150 ? 2 : a <= 200 ? 3 : a <= 300 ? 4 : 5];
    let stations: { name: string; pollutant: string; aqi: number; category: string; t: number }[] = [], source = 'CAMS model via Open-Meteo', basis: 'observed' | 'estimated' = 'estimated', t = rec.t;
    let rows = ctx.cacheGet<typeof stations>('airnow');
    if (!rows) {
      try {
        rows = (await airNowAreas({ state: 'MA', areas: ['Boston Metro'], tz: CITY.tz, timeoutMs: 40_000 })).map((row) => ({ name: 'Boston Metro', pollutant: row.pollutant, aqi: row.aqi, category: row.category, t: row.t }));
        ctx.cacheSet('airnow', rows, 55 * 60e3);
      } catch (e: any) { ctx.log('AirNow file unavailable: ' + e.message); rows = []; }
    }
    stations = rows.filter((x) => Date.now() - x.t < 4 * 3600e3);
    let aqi = rec.aqi, pm25Aqi: number | undefined, category = aqi == null ? undefined : cat(aqi);
    if (stations.length) {
      const top = stations.reduce((m, x) => (x.aqi > m.aqi ? x : m));
      aqi = top.aqi; category = top.category; pm25Aqi = stations.find((x) => x.pollutant === 'PM2.5')?.aqi; source = 'EPA AirNow (Boston Metro), with CAMS model concentrations via Open-Meteo'; basis = 'observed'; t = top.t;
    }
    ctx.env('air', clean({ aqi, category, pm25: rec.pm25, pm10: rec.pm10, ozone: rec.ozone, no2: rec.no2, pm25Aqi, dust: rec.dust, aod: rec.aod, unit: 'µg/m³', stations, sources: [source] }), t, basis);
    ctx.env('uv', clean({ uv: rec.uv, clearSky: rec.uvClearSky, maxToday: rec.uvMaxToday, source: 'CAMS model via Open-Meteo' }), rec.t, rec.basis);
  },
});

const BBOX = { west: -72.4, south: 41.4, east: -69.6, north: 43.4 };
/** Radar frames as tiles (CORS *) plus single WMS-T images (no CORS header: draw server-side or via proxy). */
const radar = defineAdapter({
  id: 'radar',
  intervalMs: 4 * 60e3,
  staleAfterMs: 25 * 60e3,
  async poll(ctx) {
    const rec = await radarComposite({ bounds: BBOX, width: 560, height: 400, frames: 13, timeoutMs: 30_000 });
    if (radarAgeMs(rec) > 45 * 60e3) throw new Error('radar composite is ' + Math.round(radarAgeMs(rec) / 60e3) + ' minutes old');
    ctx.env('radar', {
      provider: 'IEM NEXRAD composite (base reflectivity n0q)', url: rec.url, tiles: rec.tiles, tileScheme: 'xyz', tileZoom: [1, 10],
      bounds: rec.bounds, width: rec.width, height: rec.height, cors: { tiles: true, url: false }, frames: rec.frames, units: 'dBZ color table n0q',
      attribution: 'NEXRAD: NOAA/NWS, composite by Iowa Environmental Mesonet',
    }, rec.t);
  },
});

export default [forecast, normals, air, radar];
