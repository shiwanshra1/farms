import type { I18nText, Playbook, Threat } from '@anvaddya/shared';
import type { RiskFlag } from '@anvaddya/shared';

/** One event per threat per cell (B8): the flagged days of a threat merged into one window. */
export interface ThreatWindow {
  threat: Threat;
  from: string;
  to: string;
  level: 'warning' | 'danger';
}

export function threatWindows(flags: RiskFlag[]): ThreatWindow[] {
  const by = new Map<Threat, ThreatWindow>();
  for (const f of flags) {
    const w = by.get(f.threat);
    if (!w) by.set(f.threat, { threat: f.threat, from: f.date, to: f.date, level: f.severity });
    else {
      if (f.date < w.from) w.from = f.date;
      if (f.date > w.to) w.to = f.date;
      if (f.severity === 'danger') w.level = 'danger';
    }
  }
  return [...by.values()].sort((a, b) => a.threat.localeCompare(b.threat));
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
export function eventSeverity(level: ThreatWindow['level'], sensitivity: number): 1 | 2 | 3 {
  const s = Math.round((level === 'danger' ? 3 : 2) * sensitivity);
  return Math.min(3, Math.max(1, s)) as 1 | 2 | 3;
}

/** Steps for the draft: the playbook for the threat that covers the most common stage, else the first. */
export function playbookSteps(threat: Threat, stageKey: string | undefined, playbooks: Playbook[]): I18nText[] {
  const pbs = playbooks.filter((p) => p.threat === threat);
  const pb = pbs.find((p) => stageKey && p.stageKeys?.includes(stageKey)) ?? pbs[0];
  return (pb?.steps ?? []).map((s) => s as I18nText);
}
