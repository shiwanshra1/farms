import { z } from 'zod';
import { localDate, rupees } from './primitives';

/**
 * UX 1.1 §9: price forecasts. S3 holds the contract only; the statistics (seasonal-naive-trend@1 and
 * short-trend@1) come in D5 behind `PriceForecaster`, so an ML model can replace them later.
 */

export const FORECAST_BASES = ['market', 'district', 'state'] as const;
export const FORECAST_GRANULARITIES = ['day', 'month'] as const;

/** `period` is `YYYY-MM` for monthly forecasts and `YYYY-MM-DD` for daily ones. */
export const forecastPoint = z.object({
  period: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/),
  mid: rupees,
  p10: rupees,
  p90: rupees,
});
export type ForecastPoint = z.infer<typeof forecastPoint>;

export const priceForecast = z.object({
  /** e.g. 'seasonal-naive-trend@1', 'short-trend@1', 'ml-lgbm@1'. */
  method: z.string().min(1),
  granularity: z.enum(FORECAST_GRANULARITIES),
  basis: z.enum(FORECAST_BASES),
  commodity: z.string().min(1),
  districtLgd: z.string().min(1),
  market: z.string().optional(),
  /** Last day of the data used. */
  asOf: localDate,
  lastPrice: rupees,
  /** 6 monthly or 30 daily points. */
  points: z.array(forecastPoint).max(31),
  /** Period with the highest mid; null when the forecast is flat or missing. */
  bestPeriod: z.string().nullable(),
  /** Share of past years that were higher in that period than now, keyed by period (≥ 3 years). */
  upChance: z.record(z.string(), z.number().min(0).max(1)).optional(),
  yearsUsed: z.number().int().min(0),
});
export type PriceForecast = z.infer<typeof priceForecast>;

/** One month of a mandi series (D1 `mandi_series.months`, UX 1.1 §18). */
export const monthlyPoint = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  median: rupees,
  p10: rupees.optional(),
  p90: rupees.optional(),
  days: z.number().int().min(0),
});
export type MonthlyPoint = z.infer<typeof monthlyPoint>;

export const dailyPoint = z.object({ date: localDate, modal: rupees });
export type DailyPoint = z.infer<typeof dailyPoint>;

export interface ForecastContext {
  commodity: string;
  districtLgd: string;
  market?: string;
  basis: PriceForecast['basis'];
  /** Last period of data: `YYYY-MM` (monthly) or `YYYY-MM-DD` (daily). */
  asOf: string;
  horizon: number;
}

/** Any forecaster: statistics now, ML later (UX 1.1 §9.2). Returns null when data is too thin. */
export interface PriceForecaster<P = MonthlyPoint | DailyPoint> {
  id: string;
  granularity: PriceForecast['granularity'];
  forecast(series: P[], ctx: ForecastContext): PriceForecast | null;
}

/** No price suggestion and no "best month" claim below this many years of data (UX 1.1 §11). */
export const MIN_FORECAST_YEARS = 3;
