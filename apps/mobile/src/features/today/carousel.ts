import type { HomeDoc, NextTask } from '@anvaddya/shared';
import type { IconName } from '@/components/Icon';
import type { SkyState } from '@/components/SkyScene';
import { skyWeatherOf } from './today';

type HomeCrop = HomeDoc['crops'][number];

const DAY_MS = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** The three countdowns on a Home card, in this order (UX 1.1 §5.1). Missing kinds are hidden. */
export const COUNTDOWN_KINDS = ['spray', 'fertiliser', 'irrigation'] as const satisfies readonly NextTask['kind'][];
export const COUNTDOWN_ICON: Record<(typeof COUNTDOWN_KINDS)[number], IconName> = {
  spray: 'spray',
  fertiliser: 'sack',
  irrigation: 'water',
};
/** The ring shows days left out of this many (decoration only). */
export const COUNTDOWN_RING_DAYS = 14;

export interface CardCountdown {
  kind: (typeof COUNTDOWN_KINDS)[number];
  dueOn: string;
  daysLeft: number;
}

export interface CardModel {
  daysSinceSowing: number;
  daysToHarvest: number;
  /** 0–100, whole number. */
  grownPct: number;
  countdowns: CardCountdown[];
}

/**
 * Pure: what one Home crop card shows. Countdowns come from `home.crops[].nextTasks` (built by
 * the Worker with `computeTasks`); a task already past (old home doc) is dropped.
 */
export function cardModel(c: HomeCrop, today: string): CardModel {
  const since = c.sowDate ? Math.max(0, days(c.sowDate, today)) : Math.max(0, c.day);
  const countdowns: CardCountdown[] = [];
  for (const kind of COUNTDOWN_KINDS) {
    const t = c.nextTasks?.find((x) => x.kind === kind && x.dueOn >= today);
    if (t) countdowns.push({ kind, dueOn: t.dueOn, daysLeft: days(today, t.dueOn) });
  }
  return {
    daysSinceSowing: since,
    daysToHarvest: Math.max(0, c.totalDays - since),
    grownPct: Math.round(Math.max(0, Math.min(1, since / c.totalDays)) * 100),
    countdowns,
  };
}

/** IST hour of a moment. */
const istHour = (now: Date) => new Date(now.getTime() + 330 * 60_000).getUTCHours();

/** The sky on the cards: night after 19:00 / before 06:00 IST, else `weather.now`, else today's symbol. */
export function cardSky(weather: HomeDoc['weather'] | undefined, now: Date): SkyState {
  const h = istHour(now);
  if (h >= 19 || h < 6) return 'night';
  if (weather?.now) return weather.now.sky;
  const w = skyWeatherOf(weather?.days[0]?.symbol);
  if (w === 'storm') return 'storm';
  if (w === 'rain') return 'rain';
  if (w === 'cloudy' || w === 'fog' || w === 'haze') return 'cloudy';
  return 'sunny';
}

/** Cards in order of the next due task (UX 1.1 §5.1); crops with none go last, oldest sowing first. */
export function orderCrops(crops: HomeCrop[], today: string): HomeCrop[] {
  const next = (c: HomeCrop) => c.nextTasks?.filter((t) => t.dueOn >= today).map((t) => t.dueOn).sort()[0] ?? '9999-12-31';
  return [...crops].sort((a, b) => next(a).localeCompare(next(b)) || b.day - a.day);
}

/** "01 / 05" */
export const pad2 = (n: number) => String(n).padStart(2, '0');
