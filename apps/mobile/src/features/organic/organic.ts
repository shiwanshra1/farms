import type { Localized, OrganicContent, OrganicPlanTask, OrganicRecipe, SoilAction, SoilType, WaterSource } from '@anvaddya/shared';
import { localName } from '@/features/farm/farm';
import { addDays } from '@/features/plan/plan';

/** A26 Organic toolkit (§8.5). Pure helpers; content comes from the bundle (PLACEHOLDER until verified). */

export interface DatedOrganicTask extends OrganicPlanTask {
  due: string;
  /** done = more than 30 days past; now = due within ±30 days; later = after that. */
  when: 'done' | 'now' | 'later';
}

const WINDOW_DAYS = 30;

/** "My move to organic": the 3-year plan dated from the day the farmer started. */
export function organicTasks(plan: readonly OrganicPlanTask[], startedOn: string, today: string): DatedOrganicTask[] {
  return [...plan]
    .sort((a, b) => a.dayOffset - b.dayOffset || a.id.localeCompare(b.id))
    .map((t) => {
      const due = addDays(startedOn, t.dayOffset);
      const when = due < addDays(today, -WINDOW_DAYS) ? 'done' : due <= addDays(today, WINDOW_DAYS) ? 'now' : 'later';
      return { ...t, due, when };
    });
}

/** Organic tasks for the care plan: the ones due around now (tagged "Organic" on screen). */
export const organicCareTasks = (plan: readonly OrganicPlanTask[], startedOn: string | undefined, today: string) =>
  startedOn ? organicTasks(plan, startedOn, today).filter((t) => t.when === 'now') : [];

/** "Soil health": the actions that match this plot. An action without conditions fits every plot. */
export function soilActionsFor(
  actions: readonly SoilAction[],
  plot: { soilType?: SoilType; waterSources?: readonly WaterSource[] },
  lastFamily: string | null | undefined,
): SoilAction[] {
  return actions.filter((a) => {
    const w = a.when ?? {};
    if (w.soils && !(plot.soilType && w.soils.includes(plot.soilType))) return false;
    if (w.afterFamily && w.afterFamily !== lastFamily) return false;
    if (w.waterSources && !w.waterSources.some((s) => plot.waterSources?.includes(s))) return false;
    return true;
  });
}

/** The text shared on WhatsApp: title, use, ingredients and numbered steps (no link, no personal data). */
export function recipeText(r: OrganicRecipe, chain: readonly string[], labels: { ingredients: string; steps: string }): string {
  const n = (x: Localized) => localName(x, chain);
  return [
    n(r.title),
    n(r.use),
    r.ingredients.length ? `${labels.ingredients}:\n${r.ingredients.map((i) => `• ${n(i)}`).join('\n')}` : '',
    `${labels.steps}:\n${r.steps.map((s, i) => `${i + 1}. ${n(s)}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const emptyOrganic: OrganicContent = { recipes: [], plan: [], soilActions: [] };
