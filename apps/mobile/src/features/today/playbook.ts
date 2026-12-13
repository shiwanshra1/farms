import type { ContentBundle, HomeDoc, Threat } from '@anvaddya/shared';

/**
 * F11: protection steps for a threat from the bundle playbooks, and the farmer's crops at risk.
 * A playbook with `stageKeys` applies to crops in those stages; one without applies to all.
 */
export function alertAdvice(bundle: Pick<ContentBundle, 'playbooks'>, threat: Threat | undefined, crops: HomeDoc['crops']) {
  const books = threat ? bundle.playbooks.filter((p) => p.threat === threat) : [];
  const applies = (b: (typeof books)[number], c: HomeDoc['crops'][number]) => !b.stageKeys?.length || b.stageKeys.includes(c.stageKey);
  const used = books.filter((b) => !b.stageKeys?.length || crops.some((c) => applies(b, c)));
  const atRisk = crops.filter((c) => used.some((b) => applies(b, c)));
  const seen = new Set<string>();
  const steps = used.flatMap((b) => b.steps).filter((s) => {
    const k = JSON.stringify(s);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { steps, atRisk };
}
