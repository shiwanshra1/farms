import type { CropStage, Playbook, Threat } from './content';
import { cropDay, stageForDay } from './care';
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

/**
 * How much a threat matters at a crop stage, 0..1 (TRD §10.2). PLACEHOLDER — founder to verify:
 * 1 when a playbook for the threat covers the stage (or covers every stage), else 0.5; 0.5 when
 * no crop is running (the farmer may still want to know).
 */
export function stageSensitivity(stageKey: string | undefined, threat: Threat, playbooks: Pick<Playbook, 'threat' | 'stageKeys'>[]): number {
  if (!stageKey) return 0.5;
  const pbs = playbooks.filter((p) => p.threat === threat);
  return pbs.some((p) => !p.stageKeys?.length || p.stageKeys.includes(stageKey)) ? 1 : 0.5;
}

/** Event severity 1..3 = flag level (warning 2, danger 3) × the highest sensitivity. */
export function eventSeverity(level: RiskFlag['severity'], sensitivity: number): 1 | 2 | 3 {
  const s = Math.round((level === 'danger' ? 3 : 2) * sensitivity);
  return Math.min(3, Math.max(1, s)) as 1 | 2 | 3;
}

export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export interface CropRisk {
  level: RiskLevel;
  /** The threat behind the level (none when low). */
  threat?: Threat;
}

/**
 * Risk of one day's weather flags for a crop at a stage (PHASE_2_SPEC §4.2). PLACEHOLDER rule —
 * founder to verify: danger → High; warning → High when the stage is sensitive to the threat (a
 * playbook covers it, e.g. heavy rain at flowering), else Medium; no flag → Low.
 */
export function cropRisk(dayFlags: readonly RiskFlag[], stageKey: string | undefined, playbooks: Pick<Playbook, 'threat' | 'stageKeys'>[]): CropRisk {
  let best: CropRisk = { level: 'low' };
  for (const f of dayFlags) {
    const sensitive = stageSensitivity(stageKey, f.threat, playbooks) >= 1;
    const level: RiskLevel = f.severity === 'danger' || sensitive ? 'high' : 'medium';
    if (RISK_LEVELS.indexOf(level) > RISK_LEVELS.indexOf(best.level)) best = { level, threat: f.threat };
  }
  return best;
}

export interface CropDayRisk extends CropRisk {
  date: string;
  /** The crop's stage on that day (undefined before sowing or after the last stage). */
  stageKey?: string;
}

/** Per-day risk for a running crop over a forecast (on the device; no reads). */
export function cropRiskDays(
  days: DaySummary[],
  crop: { sowDate: string; stages: Pick<CropStage, 'key' | 'fromDay' | 'toDay'>[] },
  playbooks: Pick<Playbook, 'threat' | 'stageKeys'>[],
  t: Thresholds = DEFAULT_THRESHOLDS,
): CropDayRisk[] {
  const flags = scanForecast(days, t);
  return days.map((d) => {
    const stageKey = stageForDay(crop.stages, cropDay(crop.sowDate, d.date))?.key;
    return { date: d.date, stageKey, ...cropRisk(flags.filter((f) => f.date === d.date), stageKey, playbooks) };
  });
}

/** The worst day (earliest among equals), or undefined when every day is low. */
export function topRisk<T extends CropRisk & { date: string }>(days: readonly T[]): T | undefined {
  let top: T | undefined;
  for (const d of days) if (d.level !== 'low' && (!top || RISK_LEVELS.indexOf(d.level) > RISK_LEVELS.indexOf(top.level))) top = d;
  return top;
}
