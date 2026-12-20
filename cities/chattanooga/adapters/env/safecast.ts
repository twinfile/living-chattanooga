import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { CENTER, inBounds, type Entity } from '../../../../shared/model.ts';
import { readings } from '../../../../server/src/adapters/env/_readings.ts';

const FRESH_MS = 14 * 864e5;
const URL = `https://api.safecast.org/measurements.json?latitude=${CENTER.lat}&longitude=${CENTER.lon}&distance=50000&per_page=100`;

/** Safecast radiation. Draw a pin only when a reading inside the city is recent; otherwise the watch stays empty. */
export default defineAdapter({
  id: 'safecast',
  intervalMs: 30 * 60e3,
  async poll(ctx) {
    const after = new Date(Date.now() - FRESH_MS).toISOString().slice(0, 10);
    const rows = await ctx.json<any[]>(URL + '&captured_after=' + after, { timeoutMs: 30000 });
    const latest = new Map<string, any>();
    for (const x of rows ?? []) {
      const lat = +x.latitude, lon = +x.longitude, t = ts(x.captured_at);
      if (!t || Date.now() - t > FRESH_MS || !Number.isFinite(lat) || !Number.isFinite(lon) || !inBounds(lat, lon)) continue;
      const key = `${lat.toFixed(3)},${lon.toFixed(3)}`, prev = latest.get(key);
      if (!prev || t > prev.t) latest.set(key, { ...x, lat, lon, t });
    }
    const out: Entity[] = [];
    for (const x of latest.values()) {
      const unit = String(x.unit ?? 'cpm');
      out.push({
        id: 'safecast:' + (x.device_id ?? x.id), kind: 'sensor', source: 'safecast', basis: 'observed',
        label: 'Safecast radiation', lat: x.lat, lon: x.lon, t: x.t, expires: Date.now() + 2 * 3600e3,
        props: { readings: readings([['Radiation', +x.value, unit]]), url: 'https://safecast.org/' },
      });
    }
    ctx.setEntities(out);
  },
});
