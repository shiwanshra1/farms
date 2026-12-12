import {
  OVERDUE_DAYS,
  SCHEMA_VERSION,
  addDays,
  computeTasks,
  cropDay,
  cropPlan,
  farmLog,
  stageForDay,
  type CareTemplate,
  type ContentBundle,
  type CropRegionVariant,
  type CropStage,
  type ScheduledTask,
} from '@anvaddya/shared';

/** Days of upcoming tasks on F19 (PRD: "upcoming tasks (7 days)"). */
export const UPCOMING_DAYS = 7;

const planFields = cropPlan.omit({ createdAt: true, updatedAt: true });
export type PlanDoc = ReturnType<typeof planFields.parse>;
export type SavedPlan = PlanDoc & { id: string };

export function parsePlan(id: string, raw: unknown): SavedPlan | null {
  const r = planFields.safeParse(raw);
  return r.success ? { ...r.data, id } : null;
}

export interface Timeline {
  /** Shown as "Day X of Y": the sowing day is day 1. */
  day: number;
  totalDays: number;
  /** 0–1 for the plant art. */
  progress: number;
  stage: CropStage | undefined;
  /** Not sown yet (a future sowing date). */
  notStarted: boolean;
  /** Past the crop's duration: time to harvest. */
  finished: boolean;
}

export function timeline(sowDate: string, variant: Pick<CropRegionVariant, 'durationDays' | 'stages'>, today: string): Timeline {
  const d = cropDay(sowDate, today);
  return {
    day: d + 1,
    totalDays: variant.durationDays,
    progress: Math.min(1, Math.max(0, d / variant.durationDays)),
    stage: stageForDay(variant.stages, d),
    notStarted: d < 0,
    finished: d >= variant.durationDays,
  };
}

/** F19: undone tasks up to 3 days overdue, and everything due in the next 7 days. */
export function upcomingTasks(sowDate: string, template: CareTemplate, done: Iterable<string>, today: string): ScheduledTask[] {
  return computeTasks({ sowDate, tasks: template.tasks, doneTaskKeys: done, from: addDays(today, -OVERDUE_DAYS), to: addDays(today, UPCOMING_DAYS) }).filter(
    (t) => !t.done || t.due >= today,
  );
}

/** F20: every task by stage, in order. Tasks before the first stage go to it; after the last, to the last. */
export function carePlan(
  sowDate: string,
  variant: Pick<CropRegionVariant, 'stages'>,
  template: CareTemplate,
  done: Iterable<string>,
): { stage: CropStage | undefined; tasks: ScheduledTask[] }[] {
  const all = computeTasks({ sowDate, tasks: template.tasks, doneTaskKeys: done, from: '0000-01-01', to: '9999-12-31' });
  const groups: { stage: CropStage | undefined; tasks: ScheduledTask[] }[] = [];
  for (const t of all) {
    const stage = stageForDay(variant.stages, t.task.dayOffset);
    const last = groups.at(-1);
    if (last && last.stage?.key === stage?.key) last.tasks.push(t);
    else groups.push({ stage, tasks: [t] });
  }
  return groups;
}

/** The variant and care template of a plan (from the current bundle; see the status note on pinning). */
export function planContent(bundle: Pick<ContentBundle, 'variants' | 'careTemplates'>, variantId: string) {
  const variant = bundle.variants.find((v) => v.id === variantId);
  const template = variant ? bundle.careTemplates.find((c) => c.id === variant.careTemplateId) : undefined;
  return variant && template ? { variant, template } : null;
}

/** F18: crops that have a variant for this plot's region, each with its variants. */
export function runningCropChoices(bundle: Pick<ContentBundle, 'variants' | 'crops'>, agroRegionId: string | undefined) {
  const variants = bundle.variants.filter((v) => !agroRegionId || v.agroRegionId === agroRegionId);
  return bundle.crops
    .map((crop) => ({ crop, variants: variants.filter((v) => v.cropId === crop.id) }))
    .filter((c) => c.variants.length > 0);
}

/** F18: a running crop is a plan without a recommendation; a sowing date in the past is fine. */
export function runningCropPlan(plotId: string, variant: Pick<CropRegionVariant, 'id' | 'cropId'>, sowDate: string, areaAcres: number, contentVersion: string): PlanDoc {
  return planFields.parse({ plotId, cropId: variant.cropId, variantId: variant.id, contentVersion, sowDate, areaAcres: Math.round(areaAcres * 100) / 100, status: 'active', schemaVersion: SCHEMA_VERSION });
}

const logFields = farmLog.options[0].omit({ createdAt: true, updatedAt: true });
export type TaskDoneLog = ReturnType<typeof logFields.parse>;

/** "I did it" → one `task_done` log (the only kind Phase 1 writes). */
export function taskDoneLog(plan: Pick<SavedPlan, 'id' | 'plotId'>, taskKey: string, date: string): TaskDoneLog {
  return logFields.parse({ kind: 'task_done', planId: plan.id, plotId: plan.plotId, taskKey, date, schemaVersion: SCHEMA_VERSION });
}
