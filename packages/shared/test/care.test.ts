import { describe, expect, it } from 'vitest';
import {
  computeTasks,
  cropDay,
  stageForDay,
  todayIST,
  todaysTasks,
  type CareTaskTemplate,
} from '../src';

const t = (id: string, dayOffset: number, avoidRain = false): CareTaskTemplate => ({
  id,
  dayOffset,
  kind: avoidRain ? 'spray' : 'weed',
  title: { hi: id, en: id },
  howTo: { hi: '', en: '' },
  avoidRain,
});

describe('computeTasks', () => {
  it('puts day 21 weeding on 6 July for a 15 June sowing', () => {
    const r = computeTasks({
      sowDate: '2027-06-15',
      tasks: [t('weed1', 21)],
      from: '2027-07-01',
      to: '2027-07-31',
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ due: '2027-07-06', shiftedForRain: false, done: false });
  });

  it('crosses month and year ends', () => {
    const r = computeTasks({
      sowDate: '2027-11-20',
      tasks: [t('a', 45)],
      from: '2028-01-01',
      to: '2028-01-31',
    });
    expect(r[0]?.due).toBe('2028-01-04');
  });

  it('moves a rain-sensitive task one day when ≥ 5 mm rain is forecast', () => {
    const r = computeTasks({
      sowDate: '2027-06-15',
      tasks: [t('spray1', 21, true)],
      forecast: [
        { date: '2027-07-06', rainMm: 5 },
        { date: '2027-07-07', rainMm: 30 },
      ],
      from: '2027-07-01',
      to: '2027-07-31',
    });
    expect(r[0]).toMatchObject({ due: '2027-07-07', shiftedForRain: true });
  });

  it('does not move for light rain or for tasks that do not avoid rain', () => {
    const r = computeTasks({
      sowDate: '2027-06-15',
      tasks: [t('spray1', 21, true), t('weed1', 21)],
      forecast: [{ date: '2027-07-06', rainMm: 4.9 }],
      from: '2027-07-01',
      to: '2027-07-31',
    });
    expect(r.map((x) => x.due)).toEqual(['2027-07-06', '2027-07-06']);
    const heavy = computeTasks({
      sowDate: '2027-06-15',
      tasks: [t('weed1', 21)],
      forecast: [{ date: '2027-07-06', rainMm: 80 }],
      from: '2027-07-01',
      to: '2027-07-31',
    });
    expect(heavy[0]?.shiftedForRain).toBe(false);
  });

  it('keeps only tasks in the window, sorted, with done marked', () => {
    const r = computeTasks({
      sowDate: '2027-06-15',
      tasks: [t('late', 40), t('b', 10), t('a', 5)],
      doneTaskKeys: ['a'],
      from: '2027-06-15',
      to: '2027-06-30',
    });
    expect(r.map((x) => [x.task.id, x.done])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });
});

describe('todaysTasks', () => {
  const tasks = [t('d-4', 6), t('d-3', 7), t('today', 10), t('tomorrow', 11), t('d+2', 12)];
  it('shows tomorrow, today and up to 3 days overdue', () => {
    const r = todaysTasks({ sowDate: '2027-06-15', tasks, today: '2027-06-25' });
    expect(r.map((x) => x.task.id)).toEqual(['d-3', 'today', 'tomorrow']);
  });
  it('drops overdue tasks once done', () => {
    const r = todaysTasks({
      sowDate: '2027-06-15',
      tasks,
      today: '2027-06-25',
      doneTaskKeys: ['d-3', 'today'],
    });
    expect(r.map((x) => [x.task.id, x.done])).toEqual([
      ['today', true],
      ['tomorrow', false],
    ]);
  });
});

describe('crop day and stage', () => {
  it('counts days from sowing', () => {
    expect(cropDay('2027-06-15', '2027-07-19')).toBe(34);
    const stages = [
      { fromDay: 0, toDay: 20 },
      { fromDay: 21, toDay: 60 },
    ];
    expect(stageForDay(stages, 34)).toBe(stages[1]);
    expect(stageForDay(stages, -2)).toBe(stages[0]);
    expect(stageForDay(stages, 90)).toBe(stages[1]);
  });
  it('reads today in IST', () => {
    // 20:00 UTC on 1 Jan is 01:30 IST on 2 Jan.
    expect(todayIST(Date.UTC(2027, 0, 1, 20, 0))).toBe('2027-01-02');
    expect(todayIST(Date.UTC(2027, 0, 1, 18, 0))).toBe('2027-01-01');
  });
});
