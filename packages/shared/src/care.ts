import type { CareTaskTemplate, CropStage } from './content';

/**
 * Care tasks are never stored. They are computed from the care-plan template
 * plus the sowing date; only completed tasks become logs.
 * "Day 21: weeding" + sown 15 June -> the task appears on 6 July.
 */

const DAY_MS = 86_400_000;

/** Parses YYYY-MM-DD as a UTC calendar date (no time-zone drift). */
export function parseLocalDate(d: string): number {
  const [y, m, day] = d.split('-').map(Number);
  if (!y || !m || !day) throw new Error(`Invalid date: ${d}`);
  return Date.UTC(y, m - 1, day);
}

export function formatLocalDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return formatLocalDate(parseLocalDate(date) + days * DAY_MS);
}

/** Day number of the crop, where the sowing day is day 0. */
export function cropDay(sowingDate: string, today: string): number {
  return Math.round((parseLocalDate(today) - parseLocalDate(sowingDate)) / DAY_MS);
}

export function stageForDay<S extends Pick<CropStage, 'fromDay' | 'toDay'>>(stages: S[], day: number): S | undefined {
  if (stages.length === 0) return undefined;
  if (day < 0) return stages[0];
  return stages.find((s) => day >= s.fromDay && day <= s.toDay) ?? stages[stages.length - 1];
}

export interface ScheduledTask {
  task: CareTaskTemplate;
  /** Date the task is due after any rain shift. */
  due: string;
  /** True when the task moved because rain was forecast. */
  shiftedForRain: boolean;
  done: boolean;
}

export interface ComputeTasksInput {
  sowingDate: string;
  tasks: CareTaskTemplate[];
  /** Dates with rain forecast (YYYY-MM-DD). */
  rainyDates?: Iterable<string>;
  /** Template task ids already logged as done. */
  doneTaskIds?: Iterable<string>;
  from: string;
  to: string;
}

/**
 * Tasks due between `from` and `to` (inclusive). Tasks that avoid rain shift
 * forward one day at a time (up to 3) past rainy days.
 */
export function computeTasks(input: ComputeTasksInput): ScheduledTask[] {
  const rainy = new Set(input.rainyDates ?? []);
  const done = new Set(input.doneTaskIds ?? []);
  const from = parseLocalDate(input.from);
  const to = parseLocalDate(input.to);
  const out: ScheduledTask[] = [];

  for (const task of input.tasks) {
    let due = addDays(input.sowingDate, task.dayOffset);
    let shifted = false;
    if (task.avoidRain) {
      for (let i = 0; i < 3 && rainy.has(due); i++) {
        due = addDays(due, 1);
        shifted = true;
      }
    }
    const dueMs = parseLocalDate(due);
    if (dueMs >= from && dueMs <= to) {
      out.push({ task, due, shiftedForRain: shifted, done: done.has(task.id) });
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.task.dayOffset - b.task.dayOffset);
}

/** Today's tasks plus overdue tasks not yet done (looking back a week). */
export function todaysTasks(input: Omit<ComputeTasksInput, 'from' | 'to'> & { today: string }): ScheduledTask[] {
  return computeTasks({ ...input, from: addDays(input.today, -7), to: input.today }).filter(
    (t) => !t.done || t.due === input.today,
  );
}
