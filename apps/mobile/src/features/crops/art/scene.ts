import type { CareTaskKind } from '@anvaddya/shared';
import { ground, plant, sky, task } from './plantArt.generated';

export type SkyWeather = 'clear' | 'partly-cloudy' | 'cloudy' | 'rain' | 'storm' | 'haze' | 'fog' | 'hot';
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';
export type Season = keyof typeof ground;

export interface Scene {
  sky: keyof typeof sky;
  ground: Season;
  plant: keyof typeof plant;
  task?: keyof typeof task;
}

/** Hour in India (IST has no daylight saving). */
export const istHour = (now: Date): number => (now.getUTCHours() + 5 + (now.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;

/** PLACEHOLDER — founder to verify: dawn 5–6, day 7–16, dusk 17–18, night otherwise (IST). */
export function timeOfDay(now: Date): TimeOfDay {
  const h = istHour(now);
  if (h >= 5 && h < 7) return 'dawn';
  if (h >= 7 && h < 17) return 'day';
  if (h >= 17 && h < 19) return 'dusk';
  return 'night';
}

/** PLACEHOLDER — founder to verify (moves to content at B8): month → season look, IST. */
export function seasonOf(now: Date): Season {
  const m = new Date(now.getTime() + 5.5 * 3600_000).getUTCMonth() + 1;
  if (m >= 4 && m <= 6) return 'summer';
  if (m >= 7 && m <= 10) return 'monsoon';
  if (m === 2 || m === 3) return 'spring';
  return 'winter';
}

/** Sky file for a time and weather; dawn and dusk have only clear art, so other weather uses day. */
export function skyFor(tod: TimeOfDay, weather: SkyWeather): Scene['sky'] {
  if ((tod === 'dawn' || tod === 'dusk') && weather === 'clear') return `${tod}-clear`;
  const half = tod === 'night' ? 'night' : 'day';
  const w = half === 'night' && weather === 'hot' ? 'clear' : weather;
  return `${half}-${w}` as Scene['sky'];
}

/** Plant drawing from the stage's `art` key (content), else from progress. */
export function plantFor(progress: number, stageArt: string | undefined, hint?: CareTaskKind): Scene['plant'] {
  const key =
    stageArt === 'stage-germination' ? (progress < 0.03 ? 0 : 1)
    : stageArt === 'stage-vegetative' ? 2
    : stageArt === 'stage-flowering' ? 3
    : stageArt === 'stage-maturity' ? 4
    : progress < 0.03 ? 0 : progress < 0.15 ? 1 : progress < 0.5 ? 2 : progress < 0.8 ? 3 : 4;
  if (key === 2 && hint === 'irrigate') return 'stage-2-thirsty';
  if (key === 2 && hint === 'feed') return 'stage-2-pale';
  return (['stage-0-seed', 'stage-1-seedling', 'stage-2-vegetative', 'stage-3-flowering', 'stage-4-ready'] as const)[key]!;
}

export function plantScene(o: { progress: number; stageArt?: string; now: Date; weather?: SkyWeather; taskKind?: CareTaskKind }): Scene {
  return {
    sky: skyFor(timeOfDay(o.now), o.weather ?? 'clear'),
    ground: seasonOf(o.now),
    plant: plantFor(o.progress, o.stageArt, o.taskKind),
    task: o.taskKind,
  };
}

export const layers = { sky, ground, plant, task };
