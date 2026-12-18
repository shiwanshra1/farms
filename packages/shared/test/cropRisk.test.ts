import { describe, expect, it } from 'vitest';
import { cropRisk, cropRiskDays, topRisk, type DaySummary, type RiskFlag } from '../src';

const playbooks = [
  { threat: 'heavy_rain' as const, stageKeys: ['germination', 'flowering'] },
  { threat: 'frost' as const, stageKeys: ['flowering'] },
  { threat: 'high_wind' as const },
];
const flag = (threat: RiskFlag['threat'], severity: RiskFlag['severity'] = 'warning'): RiskFlag => ({ date: '2027-01-01', threat, severity });

describe('cropRisk (A20)', () => {
  it('no flags → Low', () => expect(cropRisk([], 'flowering', playbooks)).toEqual({ level: 'low' }));
  it('flowering + heavy rain → High', () => expect(cropRisk([flag('heavy_rain')], 'flowering', playbooks)).toEqual({ level: 'high', threat: 'heavy_rain' }));
  it('vegetative + heavy rain (stage not sensitive) → Medium', () => expect(cropRisk([flag('heavy_rain')], 'vegetative', playbooks).level).toBe('medium'));
  it('very heavy rain (danger) → High at any stage', () => expect(cropRisk([flag('heavy_rain', 'danger')], 'vegetative', playbooks).level).toBe('high'));
  it('a playbook without stages covers every stage', () => expect(cropRisk([flag('high_wind')], 'maturity', playbooks).level).toBe('high'));
  it('no running stage → Medium for a warning', () => expect(cropRisk([flag('frost')], undefined, playbooks).level).toBe('medium'));
  it('the worst flag of the day wins', () =>
    expect(cropRisk([flag('heatwave'), flag('frost')], 'flowering', playbooks)).toEqual({ level: 'high', threat: 'frost' }));
});

describe('cropRiskDays', () => {
  const day = (date: string, over: Partial<DaySummary> = {}): DaySummary => ({ date, tMinC: 15, tMaxC: 28, rainMm: 2, windKmh: 10, ...over });
  // Stages by day of crop: germination 0–9, vegetative 10–39, flowering 40–60.
  const crop = { sowDate: '2026-11-21', stages: [{ key: 'germination', fromDay: 0, toDay: 9 }, { key: 'vegetative', fromDay: 10, toDay: 39 }, { key: 'flowering', fromDay: 40, toDay: 60 }] };

  it('uses the stage on each day: the same rain is Medium before flowering and High once it starts', () => {
    const days = [day('2026-12-30', { rainMm: 70 }), day('2026-12-31'), day('2027-01-01', { rainMm: 70 })];
    const r = cropRiskDays(days, crop, playbooks);
    expect(r.map((d) => [d.date, d.stageKey, d.level])).toEqual([
      ['2026-12-30', 'vegetative', 'medium'],
      ['2026-12-31', 'flowering', 'low'],
      ['2027-01-01', 'flowering', 'high'],
    ]);
    expect(topRisk(r)).toMatchObject({ date: '2027-01-01', level: 'high', threat: 'heavy_rain' });
  });

  it('all calm → no top risk', () => {
    expect(topRisk(cropRiskDays([day('2027-01-02'), day('2027-01-03')], crop, playbooks))).toBeUndefined();
  });
});
