import * as content from '@anvaddya/content';
import type { CareTemplate, CropRegionVariant } from '@anvaddya/shared';
import { addDays } from '@/features/plan/plan';
import { planContent } from '@/features/crops/crop';
import { MAX_SCHEDULED, fireAtIST, inboxTasks, taskReminders, type ReminderCrop } from '../reminders';

const wheat = planContent({ variants: content.variants as unknown as CropRegionVariant[], careTemplates: content.careTemplates as unknown as CareTemplate[] }, 'wheat-up-east-rabi')!;
const TODAY = '2026-12-13';
// Sown 20 days ago: first irrigation (day 21) is due tomorrow, weeding (day 30) in 10 days.
const crop = (over: Partial<ReminderCrop> = {}): ReminderCrop => ({ planId: 'cp1', sowDate: addDays(TODAY, -20), cropName: 'Wheat', template: wheat.template, done: new Set(), ...over });

describe('task reminders (AC: a task due tomorrow notifies at 07:00)', () => {
  it('07:00 IST is 01:30 UTC', () => {
    expect(fireAtIST('2026-12-14').toISOString()).toBe('2026-12-14T01:30:00.000Z');
  });

  it('the task due tomorrow is scheduled for 07:00 tomorrow, with a stable id', () => {
    const rs = taskReminders([crop()], new Date('2026-12-13T10:00:00+05:30'), TODAY);
    expect(rs[0]).toMatchObject({ id: 'task:cp1:wheat-cri-irrigate', planId: 'cp1', taskId: 'wheat-cri-irrigate', due: '2026-12-14' });
    expect(rs[0]!.fireAt.toISOString()).toBe('2026-12-14T01:30:00.000Z');
    expect(rs.map((r) => r.taskId)).toContain('wheat-weed');
    // Sorted soonest first.
    expect([...rs].sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime())).toEqual(rs);
  });

  it('skips done tasks and 07:00 already past; caps at 30', () => {
    const done = taskReminders([crop({ done: new Set(['wheat-cri-irrigate']) })], new Date('2026-12-13T10:00:00+05:30'), TODAY);
    expect(done.map((r) => r.taskId)).not.toContain('wheat-cri-irrigate');
    // A task due today at 07:00 has passed by 10:00.
    const dueToday = taskReminders([crop({ sowDate: addDays(TODAY, -21) })], new Date('2026-12-13T10:00:00+05:30'), TODAY);
    expect(dueToday.map((r) => r.taskId)).not.toContain('wheat-cri-irrigate');
    const before7 = taskReminders([crop({ sowDate: addDays(TODAY, -21) })], new Date('2026-12-13T06:00:00+05:30'), TODAY);
    expect(before7[0]?.taskId).toBe('wheat-cri-irrigate');
    const many = taskReminders(Array.from({ length: 20 }, (_, i) => crop({ planId: `cp${i}`, sowDate: TODAY })), new Date('2026-12-13T10:00:00+05:30'), TODAY);
    expect(many).toHaveLength(MAX_SCHEDULED);
  });

  it('inbox tasks: undone, late up to 3 days, next 7 days', () => {
    const tasks = inboxTasks([crop()], TODAY);
    expect(tasks.map((x) => [x.task.id, x.due])).toEqual([['wheat-cri-irrigate', '2026-12-14']]);
  });
});
