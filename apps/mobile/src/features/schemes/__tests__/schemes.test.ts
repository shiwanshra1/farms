import * as content from '@anvaddya/content';
import type { ContentBundle } from '@anvaddya/shared';
import { deadlinesOf, schemesFor, schemesFromRaw, seasonsOf } from '../schemes';

const raw = JSON.stringify({ schemes: (content as unknown as { schemes: unknown[] }).schemes });

describe('schemes', () => {
  it('keeps the extra content fields and filters by state', () => {
    const all = schemesFromRaw(raw);
    expect(all.find((s) => s.id === 'pmfby')?.rabiDeadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const up = schemesFor(all, 'UP').map((s) => s.id);
    expect(up).toContain('pm-kisan');
    expect(up).toContain('up-krishi-yantra');
    expect(up).not.toContain('hr-bhavantar-bharpai');
    expect(up.indexOf('pm-kisan')).toBeLessThan(up.indexOf('up-krishi-yantra'));
    expect(schemesFor(all, null).every((s) => s.states.length === 0)).toBe(true);
    expect(schemesFromRaw('not json')).toEqual([]);
  });

  it('orders open deadlines first and marks the farmer’s seasons', () => {
    const s = { ...schemesFromRaw(raw).find((x) => x.id === 'pmfby')!, kharifDeadline: '2026-07-31', rabiDeadline: '2026-12-31' };
    const d = deadlinesOf(s, '2026-12-13', new Set(['rabi']));
    expect(d.map((x) => [x.season, x.daysLeft, x.mine])).toEqual([
      ['rabi', 18, true],
      ['kharif', -135, false],
    ]);
  });

  it('finds the seasons of running crops', () => {
    const b = content as unknown as ContentBundle;
    const v = b.variants.find((x) => x.id === 'wheat-up-east-rabi')!;
    expect([...seasonsOf(b, [{ planId: 'p', plotId: 'x', cropId: 'wheat', day: 30, totalDays: 120, stageKey: v.stages[0]!.key }])]).toEqual(['rabi']);
  });
});
