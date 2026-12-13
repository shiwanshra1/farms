import { layers, plantFor, plantScene, seasonOf, skyFor, timeOfDay } from '../art/scene';

const ist = (s: string) => new Date(`${s}+05:30`);

describe('plant scene', () => {
  it('time of day in IST', () => {
    expect(timeOfDay(ist('2026-12-13T05:30:00'))).toBe('dawn');
    expect(timeOfDay(ist('2026-12-13T12:00:00'))).toBe('day');
    expect(timeOfDay(ist('2026-12-13T17:45:00'))).toBe('dusk');
    expect(timeOfDay(ist('2026-12-13T23:10:00'))).toBe('night');
    // 18:40 UTC is 00:10 IST the next day.
    expect(timeOfDay(new Date('2026-12-13T18:40:00Z'))).toBe('night');
  });

  it('season by month (IST)', () => {
    expect(seasonOf(ist('2026-12-13T12:00:00'))).toBe('winter');
    expect(seasonOf(ist('2026-03-01T12:00:00'))).toBe('spring');
    expect(seasonOf(ist('2026-05-01T12:00:00'))).toBe('summer');
    expect(seasonOf(ist('2026-08-01T12:00:00'))).toBe('monsoon');
    // 30 Jun 20:00 UTC is already 1 July in India.
    expect(seasonOf(new Date('2026-06-30T20:00:00Z'))).toBe('monsoon');
  });

  it('sky: dawn and dusk only when clear; no hot night', () => {
    expect(skyFor('dawn', 'clear')).toBe('dawn-clear');
    expect(skyFor('dusk', 'rain')).toBe('day-rain');
    expect(skyFor('night', 'hot')).toBe('night-clear');
    expect(skyFor('night', 'storm')).toBe('night-storm');
  });

  it('plant from the stage art, with thirsty and pale hints', () => {
    expect(plantFor(0.01, 'stage-germination')).toBe('stage-0-seed');
    expect(plantFor(0.1, 'stage-germination')).toBe('stage-1-seedling');
    expect(plantFor(0.3, 'stage-vegetative', 'irrigate')).toBe('stage-2-thirsty');
    expect(plantFor(0.3, 'stage-vegetative', 'feed')).toBe('stage-2-pale');
    expect(plantFor(0.6, 'stage-flowering', 'irrigate')).toBe('stage-3-flowering');
    expect(plantFor(0.9, undefined)).toBe('stage-4-ready');
  });

  it('every scene it can pick has art', () => {
    for (const tod of ['05:30', '12:00', '17:30', '22:00'])
      for (const weather of ['clear', 'partly-cloudy', 'cloudy', 'rain', 'storm', 'haze', 'fog', 'hot'] as const)
        for (const taskKind of ['weed', 'spray', 'irrigate', 'feed', 'sow', 'transplant', 'harvest', 'inspect', 'protect'] as const) {
          const s = plantScene({ progress: 0.3, stageArt: 'stage-vegetative', now: ist(`2026-12-13T${tod}:00`), weather, taskKind });
          expect(layers.sky[s.sky]).toMatch(/^<svg/);
          expect(layers.ground[s.ground]).toMatch(/^<svg/);
          expect(layers.plant[s.plant]).toMatch(/^<svg/);
          expect(layers.task[s.task!]).toMatch(/^<svg/);
        }
  });
});
