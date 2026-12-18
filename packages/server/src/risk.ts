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

/** Moved to `@anvaddya/shared` (A20) so the app runs the same risk math; kept here for callers. */
export { eventSeverity, stageSensitivity } from '@anvaddya/shared';

/** Steps for the draft: the playbook for the threat that covers the most common stage, else the first. */
export function playbookSteps(threat: Threat, stageKey: string | undefined, playbooks: Playbook[]): I18nText[] {
  const pbs = playbooks.filter((p) => p.threat === threat);
  const pb = pbs.find((p) => stageKey && p.stageKeys?.includes(stageKey)) ?? pbs[0];
  return (pb?.steps ?? []).map((s) => s as I18nText);
}
