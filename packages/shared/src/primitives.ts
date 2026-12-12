import { z } from 'zod';

/**
 * A point in time. Firestore returns Timestamp objects; Workers using the REST
 * API and tests use Date or ISO strings. Store instants as Firestore Timestamps.
 */
export const instant = z.union([
  z.date(),
  z.iso.datetime(),
  z.object({ seconds: z.number(), nanoseconds: z.number() }),
]);
export type Instant = z.infer<typeof instant>;

/** A calendar date in the farmer's local time zone, YYYY-MM-DD. */
export const localDate = z.iso.date();
export type LocalDate = z.infer<typeof localDate>;

/** Phone numbers are always stored in E.164 form, e.g. +919876543210. */
export const e164 = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Phone must be E.164, e.g. +919876543210');
export type E164 = z.infer<typeof e164>;

export const id = z.string().min(1).max(128);

/** Money is stored as integer paise to avoid float errors. */
export const paise = z.number().int();

export const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export type LatLng = z.infer<typeof latLng>;
