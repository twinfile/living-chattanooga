import type { Rule } from '../../server/src/intel/engine.ts';
import { ACTION_FT, MINOR_FT } from './adapters/env/water.ts';

const F = (c: number) => Math.round(c * 1.8 + 32);

export const RULES: Rule[] = [
  { id: 'river', run(c) {
    const t = c.env('tide'); if (t?.stageFt == null) return;
    const g = c.entities('gauge').find((e) => e.source === 'river-chat1'), p = { lat: 35.056111, lon: -85.306389 };
    const action = t.actionStageFt ?? ACTION_FT, flood = t.floodStageFt ?? MINOR_FT;
    if (t.stageFt >= flood) c.emit({ id: 'river-flood', kind: 'flood', text: `The Tennessee River at Chattanooga is at ${t.stageFt.toFixed(1)} ft, at or above flood stage (${flood} ft).`, certainty: 'observed', ...p, weight: 0.95, evidence: g ? [g] : [] });
    else if (t.stageFt >= action) c.emit({ id: 'river-action', kind: 'flood', text: `The Tennessee River at Chattanooga is at ${t.stageFt.toFixed(1)} ft, near flood stage (action ${action} ft, flood ${flood} ft).`, certainty: 'observed', ...p, weight: 0.8, evidence: g ? [g] : [] });
  } },
  { id: 'nws', run(c) {
    const alerts = c.events('weather-alert').filter((e) => e.source === 'nws-alerts' && e.severity >= 2 && (!e.end || e.end > c.now));
    if (alerts[0]) c.emit({ id: 'nws-warn:' + alerts[0].id, kind: 'weather', text: alerts[0].title, certainty: 'observed', lat: alerts[0].lat, lon: alerts[0].lon, weight: 0.9, evidence: alerts.slice(0, 3) });
    const w = c.env('weather'); if (w?.tempC != null && (w.gustMps ?? 0) > 13.4) c.emit({ id: 'wind', kind: 'weather', text: `${F(w.tempC)}° with gusts to ${Math.round(w.gustMps * 2.237)} mph at Lovell Field.`, certainty: 'observed', lat: 35.0353, lon: -85.2038, weight: 0.55, sources: ['weather-now'] });
    if (w?.tempC != null) { const n = c.env('normals'); if (n?.recordHighC != null && w.tempC >= n.recordHighC - 1) c.emit({ id: 'rec-hi', kind: 'weather', text: `${F(w.tempC)}° is within reach of the record high for today, ${F(n.recordHighC)}° in ${n.recordHighYear}.`, certainty: 'observed', weight: 0.85, sources: ['weather-now', 'climate-normals'] }); else if (n?.recordLowC != null && w.tempC <= n.recordLowC + 1) c.emit({ id: 'rec-lo', kind: 'weather', text: `${F(w.tempC)}° is within reach of the record low for today, ${F(n.recordLowC)}° in ${n.recordLowYear}.`, certainty: 'observed', weight: 0.85, sources: ['weather-now', 'climate-normals'] }); else if (n?.highC != null && w.tempC > n.highC + 5.5) c.emit({ id: 'warm', kind: 'weather', text: `${F(w.tempC)}°, ${Math.round((w.tempC - n.highC) * 1.8)}° above the normal high for today.`, certainty: 'observed', weight: 0.5, lat: 35.0456, lon: -85.3097, sources: ['weather-now', 'climate-normals'] }); }
  } },
  { id: 'air', run(c) {
    const a = c.env('air'); if (a?.aqi != null && a.aqi > 100) c.emit({ id: 'aqi', kind: 'weather', text: `Air quality in Chattanooga is ${a.category ?? 'unhealthy'} (AQI ${a.aqi}).`, certainty: a.stations?.length ? 'observed' : 'inferred', weight: 0.7, sources: ['air-quality'] });
  } },
  { id: 'fire', run(c) {
    const fires = c.events('fire').filter((e) => e.source === 'firms-fires');
    if (fires[0]) c.emit({ id: 'firms', kind: 'weather', text: `${fires.length === 1 ? 'A satellite fire detection is' : fires.length + ' satellite fire detections are'} inside the city bounds.`, certainty: 'observed', lat: fires[0].lat, lon: fires[0].lon, weight: 0.75, evidence: fires.slice(0, 4), sources: ['firms-fires'] });
  } },
  { id: 'sky', run(c) {
    const a = c.env('aurora'); if (a?.kp >= 7) c.emit({ id: 'aurora', kind: 'sky', text: `Geomagnetic storm: Kp ${a.kp}. Aurora is possible low in the north if skies are dark and clear.`, certainty: 'inferred', weight: 0.9, sources: ['space-weather'] });
  } },
  { id: 'holiday', run(c) {
    const today = c.events('community').find((e) => e.source === 'us-holidays' && e.start && e.start <= c.now && (e.end ?? e.start) >= c.now);
    if (today) c.emit({ id: 'holiday:' + today.id, kind: 'city', text: `Today is ${today.title}.`, certainty: 'observed', weight: 0.4, evidence: [today], sources: ['us-holidays'] });
  } },
];
