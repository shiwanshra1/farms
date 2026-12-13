import * as content from '@anvaddya/content';
import type { ContentBundle, HomeDoc } from '@anvaddya/shared';
import { alertAdvice } from '../playbook';
import { istDayOf, progressOf, riskByDate, skyWeatherOf, sowDateOf, weatherIcon } from '../today';

const bundle = content as unknown as ContentBundle;

describe('today helpers', () => {
  it('maps MET symbols to the sky and an icon', () => {
    expect(skyWeatherOf('clearsky_day')).toBe('clear');
    expect(skyWeatherOf('fair_night')).toBe('partly-cloudy');
    expect(skyWeatherOf('heavyrainandthunder')).toBe('storm');
    expect(skyWeatherOf('lightrainshowers_day')).toBe('rain');
    expect(skyWeatherOf('fog')).toBe('fog');
    expect(skyWeatherOf(undefined)).toBe('clear');
    expect(weatherIcon('cloudy')).toBe('weather-cloudy');
  });

  it('flags risk days with the shared scan', () => {
    const m = riskByDate([
      { date: '2026-12-14', tMaxC: 20, tMinC: 9, rainMm: 120, windKmh: 5 },
      { date: '2026-12-15', tMaxC: 20, tMinC: 9, rainMm: 0, windKmh: 5 },
    ]);
    expect(m.get('2026-12-14')?.[0]?.threat).toBe('heavy_rain');
    expect(m.has('2026-12-15')).toBe(false);
  });

  it('progress, sowing date and IST day', () => {
    expect(progressOf({ planId: 'p', plotId: 'x', cropId: 'wheat', day: 60, totalDays: 120, stageKey: 's' })).toBe(0.5);
    expect(sowDateOf(30, '2026-12-13')).toBe('2026-11-13');
    expect(istDayOf('2026-12-12T20:00:00Z')).toBe('2026-12-13');
    expect(istDayOf({ seconds: Date.parse('2026-12-12T10:00:00Z') / 1000, nanoseconds: 0 })).toBe('2026-12-12');
  });
});

describe('alertAdvice', () => {
  const crop = (stageKey: string): HomeDoc['crops'][number] => ({ planId: stageKey, plotId: 'p', cropId: 'wheat', day: 30, totalDays: 120, stageKey });
  it('takes the threat playbook steps that apply to the running crops', () => {
    const books = bundle.playbooks.filter((p) => p.threat === 'heavy_rain');
    expect(books.length).toBeGreaterThan(0);
    const staged = books.find((b) => b.stageKeys?.length);
    const stage = staged?.stageKeys?.[0] ?? 'vegetative';
    const r = alertAdvice(bundle, 'heavy_rain', [crop(stage), crop('no-such-stage')]);
    expect(r.steps.length).toBeGreaterThan(0);
    expect(r.atRisk.map((c) => c.stageKey)).toContain(stage);
    expect(alertAdvice(bundle, undefined, [crop(stage)])).toEqual({ steps: [], atRisk: [] });
  });
});
