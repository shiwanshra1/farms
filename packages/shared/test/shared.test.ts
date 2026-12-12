import { describe, expect, it } from 'vitest';
import {
  computeTasks,
  cropDay,
  formatINR,
  groupIndian,
  hasConsent,
  inWindow,
  needsConsent,
  scanForecast,
  stageForDay,
  toE164India,
  CURRENT_NOTICE_VERSION,
  type CareTaskTemplate,
} from '../src';

const t = (id: string, dayOffset: number, avoidRain = false): CareTaskTemplate => ({
  id,
  dayOffset,
  kind: 'weed',
  title: { hi: id, en: id },
  howTo: { hi: '', en: '' },
  avoidRain,
});

describe('care tasks', () => {
  it('puts day 21 weeding on 6 July for a 15 June sowing', () => {
    const r = computeTasks({ sowingDate: '2027-06-15', tasks: [t('weed1', 21)], from: '2027-07-01', to: '2027-07-31' });
    expect(r[0]?.due).toBe('2027-07-06');
  });
  it('shifts spraying past rainy days', () => {
    const r = computeTasks({
      sowingDate: '2027-06-15',
      tasks: [t('spray1', 21, true)],
      rainyDates: ['2027-07-06', '2027-07-07'],
      from: '2027-07-01',
      to: '2027-07-31',
    });
    expect(r[0]).toMatchObject({ due: '2027-07-08', shiftedForRain: true });
  });
  it('counts crop days and stages', () => {
    expect(cropDay('2027-06-15', '2027-07-19')).toBe(34);
    const stages = [
      { fromDay: 0, toDay: 20 },
      { fromDay: 21, toDay: 60 },
    ];
    expect(stageForDay(stages, 34)).toBe(stages[1]);
  });
});

describe('format', () => {
  it('groups rupees the Indian way', () => {
    expect(groupIndian(125000)).toBe('1,25,000');
    expect(groupIndian(12345678)).toBe('1,23,45,678');
    expect(formatINR(12500000)).toBe('₹1,25,000');
  });
  it('normalises Indian phones', () => {
    expect(toE164India('098765 43210')).toBe('+919876543210');
    expect(toE164India('+91 98765-43210')).toBe('+919876543210');
    expect(toE164India('12345')).toBeNull();
  });
});

describe('consent', () => {
  const s = {
    noticeVersion: CURRENT_NOTICE_VERSION,
    purposes: { core: true, whatsappAlerts: true, research: false, offers: false },
    updatedAt: new Date(),
  };
  it('needs consent when missing or outdated', () => {
    expect(needsConsent(null)).toBe(true);
    expect(needsConsent({ ...s, noticeVersion: 'old' })).toBe(true);
    expect(needsConsent(s)).toBe(false);
  });
  it('blocks every purpose without core consent', () => {
    expect(hasConsent(s, 'whatsappAlerts')).toBe(true);
    expect(hasConsent({ ...s, purposes: { ...s.purposes, core: false } }, 'whatsappAlerts')).toBe(false);
    expect(hasConsent(s, 'offers')).toBe(false);
  });
});

describe('risk', () => {
  it('flags heavy rain, wind and dry spells', () => {
    const flags = scanForecast([
      { date: '2027-08-01', tMaxC: 33, tMinC: 26, rainMm: 120, windKmh: 20 },
      { date: '2027-08-02', tMaxC: 33, tMinC: 26, rainMm: 70, windKmh: 60 },
    ]);
    expect(flags).toContainEqual({ date: '2027-08-01', threat: 'heavy_rain', severity: 'danger' });
    expect(flags).toContainEqual({ date: '2027-08-02', threat: 'heavy_rain', severity: 'warning' });
    expect(flags.some((f) => f.threat === 'high_wind')).toBe(true);
  });
  it('handles windows that wrap the year', () => {
    expect(inWindow('12-20', { from: '12-01', to: '01-31' })).toBe(true);
    expect(inWindow('01-10', { from: '12-01', to: '01-31' })).toBe(true);
    expect(inWindow('06-10', { from: '12-01', to: '01-31' })).toBe(false);
  });
});
