import { scanForecast, type DaySummary, type HomeDoc, type RiskFlag, type Threat } from '@anvaddya/shared';
import type { IconName } from '@/components';
import type { SkyWeather } from '@/features/crops/art/scene';

/** F10 weather strip: today and the next 3 days (PRD §6.2). */
export const STRIP_DAYS = 4;

/** MET Norway symbol code (e.g. `lightrainshowers_day`) → the plant picture's sky. */
export function skyWeatherOf(symbol: string | undefined): SkyWeather {
  const s = (symbol ?? '').replace(/_(day|night|polartwilight)$/, '');
  if (!s || s === 'clearsky' || s === 'fair') return s === 'fair' ? 'partly-cloudy' : 'clear';
  if (s.includes('thunder')) return 'storm';
  if (s.includes('rain') || s.includes('sleet') || s.includes('snow')) return 'rain';
  if (s === 'fog') return 'fog';
  if (s === 'partlycloudy') return 'partly-cloudy';
  return 'cloudy';
}

const ICON: Record<SkyWeather, IconName> = {
  clear: 'weather-sunny',
  'partly-cloudy': 'weather-partly-cloudy',
  cloudy: 'weather-cloudy',
  rain: 'weather-pouring',
  storm: 'weather-lightning-rainy',
  haze: 'weather-hazy',
  fog: 'weather-fog',
  hot: 'weather-sunny-alert',
};
export const weatherIcon = (symbol: string | undefined): IconName => ICON[skyWeatherOf(symbol)];

/** The phrase key (`today.sky.*`) for a day's weather. */
export const skyKey = (symbol: string | undefined): SkyWeather => skyWeatherOf(symbol);

/**
 * F12 risk days. The Worker's flags are not on the home doc, so the phone runs the same shared
 * scan over the forecast (default thresholds) to highlight days.
 */
export function riskByDate(days: DaySummary[]): Map<string, RiskFlag[]> {
  const m = new Map<string, RiskFlag[]>();
  for (const f of scanForecast(days)) m.set(f.date, [...(m.get(f.date) ?? []), f]);
  return m;
}

export const THREAT_ICON: Record<Threat, IconName> = {
  heavy_rain: 'weather-pouring',
  flood: 'home-flood',
  hail: 'weather-hail',
  cyclone: 'weather-hurricane',
  frost: 'snowflake',
  heatwave: 'thermometer-high',
  dry_spell: 'water-off',
  high_wind: 'weather-windy',
  pest: 'bug',
};

/** Progress through the season, 0..1, for the plant picture. */
export const progressOf = (c: HomeDoc['crops'][number]) => Math.max(0, Math.min(1, c.day / c.totalDays));

/** The crop's sowing date back from its day number (sowing day is day 0). */
export function sowDateOf(day: number, today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - day * 86_400_000).toISOString().slice(0, 10);
}

/** The IST calendar day of a stored moment (Date, ISO string or Firestore Timestamp). */
export function istDayOf(v: unknown): string {
  const ms =
    v instanceof Date
      ? v.getTime()
      : typeof v === 'string'
        ? Date.parse(v)
        : v && typeof v === 'object' && 'seconds' in v
          ? Number((v as { seconds: number }).seconds) * 1000
          : NaN;
  return Number.isFinite(ms) ? new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10) : '';
}
