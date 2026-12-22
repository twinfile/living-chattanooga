import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAdapters, loadRegistry, ROOT } from '../../../server/src/core/load.ts';
import { localTime } from '../../../server/src/core/adapter.ts';
import { Intelligence } from '../../../server/src/intel/engine.ts';
import { Store } from '../../../server/src/core/store.ts';
import { RULES } from '../rules.ts';
import { ACTION_FT, MINOR_FT, POOL_FT } from '../adapters/env/water.ts';
import { airNowHourStamp, parseAirNowHourly, parseAirNowSites } from '@twinfile/feeds';
import { BOUNDS } from '../../../shared/model.ts';

describe('time', () => {
  it('parses times in Chattanooga across DST', () => {
    expect(localTime('2026-11-30 19:05')).toBe(Date.parse('2026-11-30T19:05:00-05:00'));
    expect(localTime('2026-07-04T21:30:00')).toBe(Date.parse('2026-07-04T21:30:00-04:00'));
  });
});

describe('river', () => {
  it('treats action and flood stages as published for CHAT1', () => {
    expect(POOL_FT).toBe(634);
    expect(ACTION_FT).toBe(649);
    expect(MINOR_FT).toBe(651.1);
  });
  it('notices the river at flood stage', () => {
    const now = Date.now(), s = new Store();
    s.setEnv({ key: 'tide', value: { stageFt: 651.4, actionStageFt: ACTION_FT, floodStageFt: MINOR_FT }, t: now, source: 'river-chat1', basis: 'observed' });
    new Intelligence(s, null, RULES).tick(now);
    const o = [...s.observations.values()].find((x) => x.id === 'river-flood');
    expect(o?.text).toMatch(/flood stage/);
  });
});

describe('air monitors', () => {
  it('keeps active in-bounds sites and reads GMT hourly rows', () => {
    const sites = new Map(parseAirNowSites([
      '470654002|PM2.5|4002|Siskin Dr|Active|TN5|Chattanooga-Hamilton County Air Pollution Control Bureau|R4|35.051006|-85.292867|219.300|-5.00|US|||16860| Chattanooga, TN-GA |47|TN|065|HAMILTON||',
      '470651011|O3|1011|Soddy Daisy|Active|TN5|Chattanooga-Hamilton County Air Pollution Control Bureau|R4|35.233655|-85.181864|0.000|-5.00|US|||16860| Chattanooga, TN-GA |47|TN|065|HAMILTON||',
      '132950002|PM2.5|0002|Rossville|Inactive|GA1|Georgia Department of Natural Resources|R4|34.978900|-85.300900|200.100|-5.00|US|||16860| Chattanooga, TN-GA |13|GA|295|WALKER||',
    ].join('\n'), BOUNDS).map((site) => [site.id, site]));
    expect([...sites.keys()]).toEqual(['470654002']);
    expect(sites.get('470654002')).toMatchObject({ name: 'Siskin Dr', lat: 35.051006, lon: -85.292867 });
    const rows = parseAirNowHourly('12/20/26|20:00|470654002|Siskin Dr|-5|PM2.5|UG/M3|7.5|Chattanooga-Hamilton County Air Pollution Control Bureau\n12/20/26|20:00|470654002|Siskin Dr|-5|RHUM|PERCENT|47|Chattanooga-Hamilton County Air Pollution Control Bureau');
    expect(rows).toEqual([{ id: '470654002', name: 'Siskin Dr', param: 'PM2.5', unit: 'µg/m³', value: 7.5, t: Date.parse('2026-12-20T20:00:00Z'), agency: 'Chattanooga-Hamilton County Air Pollution Control Bureau' }]);
    expect(airNowHourStamp(Date.parse('2026-12-20T20:00:00Z'))).toBe('2026122020');
  });
});

describe('feeds', () => {
  it('does not load Boston feed ids', async () => {
    const ids = (await loadAdapters()).map((a) => a.id);
    expect(ids.filter((id) => /boston|mbta|bluebikes|logan|kbos/i.test(id))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(['transit-carta', 'carta-stops', 'carta-trip-updates', 'weather-now', 'weather-forecast', 'air-quality', 'airnow-monitors', 'radar', 'nws-alerts', 'river-chat1', 'usgs-water', 'bike-chattanooga', 'gdot-events', 'safecast', 'safecast-air', 'firms-fires', 'space-weather', 'us-holidays']));
  });
  it('keeps cameras restricted and 311 off the map', () => {
    const reg = loadRegistry();
    expect(reg.find((r) => r.id === 'tdot-cameras')?.status).toBe('restricted');
    expect(reg.find((r) => r.id === 'chattanooga-311')?.status).toBe('unavailable');
  });
  it('notices a strong geomagnetic storm and a holiday today', () => {
    const now = Date.now(), s = new Store();
    s.setEnv({ key: 'aurora', value: { kp: 7 }, t: now, source: 'space-weather', basis: 'observed' });
    s.setEvents('us-holidays', '', [{ id: 'us-holidays:2026-12-25:Christmas Day', kind: 'community', source: 'us-holidays', title: 'Christmas Day', t: now, start: now - 3600e3, end: now + 3600e3, severity: 0, basis: 'scheduled', props: { allDay: true } }]);
    new Intelligence(s, null, RULES).tick(now);
    expect([...s.observations.values()].map((o) => o.id)).toEqual(expect.arrayContaining(['aurora', 'holiday:us-holidays:2026-12-25:Christmas Day']));
  });
  it('strips neighborhood contact fields from the bake file', () => {
    const g = JSON.parse(readFileSync(join(ROOT, 'cities/chattanooga/areas.geojson'), 'utf8'));
    expect(g.features.length).toBeGreaterThan(50);
    expect(Object.keys(g.features[0].properties)).toEqual(['name']);
    expect(JSON.stringify(g)).not.toMatch(/@|Specialist|president|phone/i);
  });
});
