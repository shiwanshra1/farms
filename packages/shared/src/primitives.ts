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

/** A calendar day, YYYY-MM-DD, read in IST. */
export const localDate = z.iso.date();
export type LocalDate = z.infer<typeof localDate>;

/** Phone numbers are always stored in E.164 form, e.g. +919876543210. */
export const e164 = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, 'Phone must be E.164, e.g. +919876543210');
export type E164 = z.infer<typeof e164>;

export const id = z.string().min(1).max(128);

/** Money is stored as integer rupees (AGENTS.md). */
export const rupees = z.number().int();
export type Rupees = z.infer<typeof rupees>;

export const latLng = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof latLng>;

/** Text in every supported language; `hi` and `en` are required in Phase 1. */
export const i18nText = z.object({ hi: z.string(), en: z.string() }).catchall(z.string());
export type I18nText = z.infer<typeof i18nText>;

/** Bump when a stored document's shape changes in a way readers must know about. */
export const SCHEMA_VERSION = 1;

/** Fields every Firestore document carries (TRD §7). */
export const docMeta = {
  createdAt: instant,
  updatedAt: instant,
  schemaVersion: z.number().int().min(1),
};
