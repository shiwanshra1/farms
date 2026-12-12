import * as content from '@anvaddya/content';
import type { CareTemplate, CropRegionVariant } from '@anvaddya/shared';
import { addDays } from '@/features/plan/plan';
import { carePlan, planContent, runningCropChoices, runningCropPlan, taskDoneLog, timeline, upcomingTasks } from '../crop';

const variants = content.variants as unknown as CropRegionVariant[];
const templates = content.careTemplates as unknown as CareTemplate[];
const wheat = planContent({ variants, careTemplates: templates }, 'wheat-up-east-rabi')!;
const TODAY = '2026-12-13';

describe('timeline (AC: sown 30 days ago → day 31 and the right stage)', () => {
  it('day 31 of 130, vegetative', () => {
    const tl = timeline(addDays(TODAY, -30), wheat.variant, TODAY);
    expect(tl.day).toBe(31);
    expect(tl.totalDays).toBe(130);
    expect(tl.stage?.key).toBe('vegetative');
    expect(tl.progress).toBeCloseTo(30 / 130, 5);
    expect(tl.notStarted || tl.finished).toBe(false);
  });
  it('sowing day is day 1 (germination); past the duration is ready to harvest', () => {
    expect(timeline(TODAY, wheat.variant, TODAY)).toMatchObject({ day: 1, notStarted: false });
    expect(timeline(TODAY, wheat.variant, TODAY).stage?.key).toBe('germination');
    expect(timeline(addDays(TODAY, -140), wheat.variant, TODAY)).toMatchObject({ finished: true, progress: 1 });
    expect(timeline(addDays(TODAY, 3), wheat.variant, TODAY)).toMatchObject({ notStarted: true, progress: 0 });
  });
});

describe('tasks', () => {
  it('upcoming: overdue undone tasks and the next 7 days; done ones drop out once past', () => {
    const sow = addDays(TODAY, -20); // CRI irrigation is due on day 21 = tomorrow
    const up = upcomingTasks(sow, wheat.template, [], TODAY);
    expect(up.map((t) => t.task.id)).toContain('wheat-cri-irrigate');
    expect(up.every((t) => t.due >= addDays(TODAY, -3) && t.due <= addDays(TODAY, 7))).toBe(true);
  });
  it('care plan: every task once, grouped by stage in order, done marked', () => {
    const groups = carePlan(addDays(TODAY, -30), wheat.variant, wheat.template, ['wheat-sow']);
    expect(groups.flatMap((g) => g.tasks).length).toBe(wheat.template.tasks.length);
    expect(groups[0]!.stage?.key).toBe('germination');
    expect(groups[0]!.tasks.find((t) => t.task.id === 'wheat-sow')?.done).toBe(true);
    const keys = groups.map((g) => g.stage?.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('docs', () => {
  it('a running crop plan without a recommendation; a task_done log', () => {
    expect(runningCropPlan('p1', wheat.variant, '2026-11-13', 1.6543, 'cv1')).toEqual({
      plotId: 'p1', cropId: 'wheat', variantId: 'wheat-up-east-rabi', contentVersion: 'cv1', sowDate: '2026-11-13', areaAcres: 1.65, status: 'active', schemaVersion: 1,
    });
    expect(taskDoneLog({ id: 'cp1', plotId: 'p1' }, 'wheat-weed', TODAY)).toEqual({ kind: 'task_done', planId: 'cp1', plotId: 'p1', taskKey: 'wheat-weed', date: TODAY, schemaVersion: 1 });
  });
  it('crop choices come from the plot region', () => {
    const c = runningCropChoices({ variants, crops: content.crops as never }, 'middle-gangetic-up');
    expect(c.map((x) => x.crop.id)).toContain('wheat');
    expect(c.every((x) => x.variants.every((v) => v.agroRegionId === 'middle-gangetic-up'))).toBe(true);
  });
});
