import { OVERDUE_DAYS, addDays, computeTasks, type CareTaskTemplate, type CareTemplate } from '@anvaddya/shared';
import { UPCOMING_DAYS } from '@/features/crops/crop';

/** TRD §11: each care task notifies on its due day at 07:00 IST; at most 30 scheduled at once. */
export const REMINDER_HOUR_IST = 7;
export const MAX_SCHEDULED = 30;
/** How far ahead to look for tasks to schedule (the cap usually bites first). */
export const LOOKAHEAD_DAYS = 120;

export interface ReminderCrop {
  planId: string;
  sowDate: string;
  cropName: string;
  template: CareTemplate;
  done: ReadonlySet<string>;
}

export interface Reminder {
  /** Stable per plan and task, so rescheduling replaces rather than duplicates. */
  id: string;
  planId: string;
  taskId: string;
  due: string;
  fireAt: Date;
  cropName: string;
  task: CareTaskTemplate;
}

/** 07:00 IST on a calendar day. */
export function fireAtIST(date: string, hour = REMINDER_HOUR_IST): Date {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00+05:30`);
}

/** Undone tasks whose 07:00 IST is still ahead, soonest first, capped at 30. */
export function taskReminders(crops: ReminderCrop[], now: Date, today: string, hour: number = REMINDER_HOUR_IST): Reminder[] {
  const out: Reminder[] = [];
  for (const c of crops) {
    for (const s of computeTasks({ sowDate: c.sowDate, tasks: c.template.tasks, doneTaskKeys: c.done, from: today, to: addDays(today, LOOKAHEAD_DAYS) })) {
      if (s.done) continue;
      const fireAt = fireAtIST(s.due, hour);
      if (fireAt.getTime() <= now.getTime()) continue;
      out.push({ id: `task:${c.planId}:${s.task.id}`, planId: c.planId, taskId: s.task.id, due: s.due, fireAt, cropName: c.cropName, task: s.task });
    }
  }
  return out.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.id.localeCompare(b.id)).slice(0, MAX_SCHEDULED);
}

export interface InboxTask {
  planId: string;
  cropName: string;
  task: CareTaskTemplate;
  due: string;
}

/** F40 tasks: undone, up to 3 days late and the next 7 days, soonest first. */
export function inboxTasks(crops: ReminderCrop[], today: string): InboxTask[] {
  return crops
    .flatMap((c) =>
      computeTasks({ sowDate: c.sowDate, tasks: c.template.tasks, doneTaskKeys: c.done, from: addDays(today, -OVERDUE_DAYS), to: addDays(today, UPCOMING_DAYS) })
        .filter((s) => !s.done)
        .map((s) => ({ planId: c.planId, cropName: c.cropName, task: s.task, due: s.due })),
    )
    .sort((a, b) => a.due.localeCompare(b.due) || a.cropName.localeCompare(b.cropName));
}
