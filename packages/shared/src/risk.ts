import type { Threat } from './content';
import type { DaySummary } from './models/ops';

/**
 * Default thresholds from PRD §8. The content bundle overrides them; the
 * founder verifies the numbers before launch.
 */
export interface Thresholds {
  heavyRainMm: number;
  veryHeavyRainMm: number;
  highWindKmh: number;
  heatC: number;
  coldC: number;
  frostC: number;
  dryDays: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  heavyRainMm: 64.5,
  veryHeavyRainMm: 115.6,
  highWindKmh: 40,
  heatC: 40,
  coldC: 4,
  frostC: 2,
  dryDays: 10, // PLACEHOLDER — founder to verify
};

export interface RiskFlag {
  date: string;
  threat: Threat;
  severity: 'warning' | 'danger';
}

/** Checks each forecast day against thresholds. Full risk logic is step B8. */
export function scanForecast(days: DaySummary[], t: Thresholds = DEFAULT_THRESHOLDS): RiskFlag[] {
  const flags: RiskFlag[] = [];
  for (const d of days) {
    if (d.rainMm >= t.veryHeavyRainMm)
      flags.push({ date: d.date, threat: 'heavy_rain', severity: 'danger' });
    else if (d.rainMm >= t.heavyRainMm)
      flags.push({ date: d.date, threat: 'heavy_rain', severity: 'warning' });
    const wind = Math.max(d.windKmh, d.gustKmh ?? 0);
    if (wind >= t.highWindKmh) {
      flags.push({
        date: d.date,
        threat: 'high_wind',
        severity: wind >= t.highWindKmh * 1.5 ? 'danger' : 'warning',
      });
    }
    if (d.tMaxC >= t.heatC) flags.push({ date: d.date, threat: 'heatwave', severity: 'warning' });
    if (d.tMinC <= t.frostC) flags.push({ date: d.date, threat: 'frost', severity: 'danger' });
    else if (d.tMinC <= t.coldC) flags.push({ date: d.date, threat: 'frost', severity: 'warning' });
    if (d.symbol?.includes('thunder') || d.symbol?.includes('hail')) {
      flags.push({ date: d.date, threat: 'hail', severity: 'warning' });
    }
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
