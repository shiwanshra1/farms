import type { Threat } from './content';
import type { ForecastDay } from './models/ops';

/** Default thresholds; the console's Weather and risk centre overrides them. */
export interface Thresholds {
  heavyRainMm: number;
  extremeRainMm: number;
  highWindKmh: number;
  heatC: number;
  frostC: number;
  dryDays: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  heavyRainMm: 64.5, // IMD "heavy rain" lower bound per day
  extremeRainMm: 115.6, // IMD "very heavy rain"
  highWindKmh: 50,
  heatC: 42,
  frostC: 3,
  dryDays: 10,
};

export interface RiskFlag {
  date: string;
  threat: Threat;
  severity: 'warning' | 'danger';
}

/** Checks each forecast day against thresholds. Pure and unit-tested. */
export function scanForecast(days: ForecastDay[], t: Thresholds = DEFAULT_THRESHOLDS): RiskFlag[] {
  const flags: RiskFlag[] = [];
  for (const d of days) {
    if (d.rainMm >= t.extremeRainMm) flags.push({ date: d.date, threat: 'heavy_rain', severity: 'danger' });
    else if (d.rainMm >= t.heavyRainMm) flags.push({ date: d.date, threat: 'heavy_rain', severity: 'warning' });
    const wind = Math.max(d.windKmh, d.gustKmh ?? 0);
    if (wind >= t.highWindKmh) flags.push({ date: d.date, threat: 'high_wind', severity: wind >= t.highWindKmh * 1.5 ? 'danger' : 'warning' });
    if (d.tMaxC >= t.heatC) flags.push({ date: d.date, threat: 'heatwave', severity: d.tMaxC >= t.heatC + 3 ? 'danger' : 'warning' });
    if (d.tMinC <= t.frostC) flags.push({ date: d.date, threat: 'frost', severity: d.tMinC <= 0 ? 'danger' : 'warning' });
    if (d.symbol?.includes('hail')) flags.push({ date: d.date, threat: 'hail', severity: 'danger' });
  }
  if (days.length >= t.dryDays && days.slice(0, t.dryDays).every((d) => d.rainMm < 1)) {
    flags.push({ date: days[0]!.date, threat: 'dry_spell', severity: 'warning' });
  }
  return flags;
}

/** Is month-day `md` (MM-DD) inside a window that may wrap the year end? */
export function inWindow(md: string, w: { from: string; to: string }): boolean {
  return w.from <= w.to ? md >= w.from && md <= w.to : md >= w.from || md <= w.to;
}
