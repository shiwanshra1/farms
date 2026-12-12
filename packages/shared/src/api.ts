import { z } from 'zod';
import { languageCode } from './languages';
import { role } from './roles';

/**
 * Contracts between the app/console and the API Worker (TRD §9). Each B step
 * adds the schemas for its routes here, merged before the screens that use them.
 */

/** Every error response: `{ error: { code, message } }` with a proper HTTP status. */
export const apiError = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
export type ApiError = z.infer<typeof apiError>;

/** POST /v1/auth/wa/start and /v1/auth/wa/link/start */
export const waStartReq = z.object({ deviceId: z.string().min(8).max(128) });
export type WaStartReq = z.infer<typeof waStartReq>;

export const waStartRes = z.object({
  sid: z.string(),
  /** 4 digits; the farmer sends "LOGIN <code>". */
  code: z.string().regex(/^\d{4}$/),
  waLink: z.url(),
  expiresAt: z.iso.datetime(),
});
export type WaStartRes = z.infer<typeof waStartRes>;

/** GET /v1/auth/wa/status?sid= */
export const waStatusRes = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('verified'), customToken: z.string(), isNewUser: z.boolean() }),
  /** Linking only: the phone already belongs to another account (HTTP 409). */
  z.object({ status: z.literal('conflict') }),
]);
export type WaStatusRes = z.infer<typeof waStatusRes>;

/** POST /v1/auth/bootstrap */
export const bootstrapReq = z.object({ language: languageCode.optional() });
export type BootstrapReq = z.infer<typeof bootstrapReq>;

export const bootstrapRes = z.object({
  uid: z.string(),
  role,
  farmerId: z.string().nullable(),
  /** The client must refresh its ID token when true. */
  claimsChanged: z.boolean(),
});
export type BootstrapRes = z.infer<typeof bootstrapRes>;

/** POST /v1/admin/staff/:uid/role */
export const setRoleReq = z.object({ role, zones: z.array(z.string()).max(20).optional() });
export type SetRoleReq = z.infer<typeof setRoleReq>;

/** POST /v1/service-requests/:id/notify */
export const notifyServiceRequestRes = z.object({
  emailStatus: z.enum(['pending', 'sent', 'failed']),
});
export type NotifyServiceRequestRes = z.infer<typeof notifyServiceRequestRes>;
