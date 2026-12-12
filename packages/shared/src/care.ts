import type { CareTaskTemplate, CropStage } from './content';

/**
 * Care tasks are never stored. They are computed on the device from the care
 * template and the sowing date; only completed tasks become logs (TRD §7.3).
 * "Day 21: weeding" + sown 15 June -> due 6 July.
 */

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

/** Rain (mm) on the due day that moves a rain-sensitive task by one day (PRD §6.3). */
export const RAIN_SHIFT_MM = 5;
/** Today shows tasks due today and tomorrow, and keeps undone tasks for 3 days (PRD §8). */
export const SHOW_DAYS_BEFORE = 1;
export const OVERDUE_DAYS = 3;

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

/** Today's calendar date in India. */
export function todayIST(now: number = Date.now()): string {
  return formatLocalDate(now + IST_OFFSET_MS);
}

/** Day number of the crop; the sowing day is day 0. */
export function cropDay(sowDate: string, today: string): number {
  return Math.round((parseLocalDate(today) - parseLocalDate(sowDate)) / DAY_MS);
}

export function stageForDay<S extends Pick<CropStage, 'fromDay' | 'toDay'>>(
  stages: S[],
  day: number,
): S | undefined {
  if (stages.length === 0) return undefined;
  if (day < 0) return stages[0];
  return stages.find((s) => day >= s.fromDay && day <= s.toDay) ?? stages[stages.length - 1];
}

export interface ScheduledTask {
  task: CareTaskTemplate;
  /** Due date after any rain shift. */
  due: string;
  /** True when the task moved a day because rain was forecast. */
  shiftedForRain: boolean;
  done: boolean;
}

export interface ForecastRain {
  date: string;
  rainMm: number;
}

export interface ComputeTasksInput {
  sowDate: string;
  tasks: CareTaskTemplate[];
  /** Daily forecast; only `rainMm` is used. */
  forecast?: ForecastRain[];
  /** Template task ids already logged as `task_done`. */
  doneTaskKeys?: Iterable<string>;
  from: string;
  to: string;
}

/**
 * Tasks due between `from` and `to` (inclusive), sorted by due date. A task
 * marked `avoidRain` moves one day later when ≥ 5 mm of rain is forecast on its due day.
 */
export function computeTasks(input: ComputeTasksInput): ScheduledTask[] {
  const rain = new Map((input.forecast ?? []).map((d) => [d.date, d.rainMm]));
  const done = new Set(input.doneTaskKeys ?? []);
  const out: ScheduledTask[] = [];

  for (const task of input.tasks) {
    let due = addDays(input.sowDate, task.dayOffset);
    const shifted = task.avoidRain && (rain.get(due) ?? 0) >= RAIN_SHIFT_MM;
    if (shifted) due = addDays(due, 1);
    if (due >= input.from && due <= input.to) {
      out.push({ task, due, shiftedForRain: shifted, done: done.has(task.id) });
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.task.dayOffset - b.task.dayOffset);
}

/** Tasks for the Today screen: due tomorrow or today, plus undone tasks up to 3 days overdue. */
export function todaysTasks(
  input: Omit<ComputeTasksInput, 'from' | 'to'> & { today: string },
): ScheduledTask[] {
  return computeTasks({
    ...input,
    from: addDays(input.today, -OVERDUE_DAYS),
    to: addDays(input.today, SHOW_DAYS_BEFORE),
  }).filter((t) => !t.done || t.due >= input.today);
}
