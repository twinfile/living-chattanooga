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
  } },
];
