import { z } from 'zod';
import { consentPurposes } from './consent';
import { languageCode } from './languages';
import { dataRequestType } from './consent';

/** Contracts between the app/console and the API Worker. */

export const waLoginStartRes = z.object({
  sessionId: z.string(),
  code: z.string(), // "LOGIN 482193"
  waLink: z.url(),
  expiresAt: z.iso.datetime(),
});
export type WaLoginStartRes = z.infer<typeof waLoginStartRes>;

export const waLoginStatusRes = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('verified'), customToken: z.string(), isNewUser: z.boolean() }),
  z.object({ status: z.literal('conflict'), message: z.string() }),
]);
export type WaLoginStatusRes = z.infer<typeof waLoginStatusRes>;

export const bootstrapReq = z.object({ language: languageCode.optional() });
export const bootstrapRes = z.object({
  uid: z.string(),
  role: z.string(),
  farmerId: z.string().nullable(),
  claimsChanged: z.boolean(),
});
export type BootstrapRes = z.infer<typeof bootstrapRes>;

export const consentReq = z.object({
  farmerId: z.string(),
  purposes: consentPurposes,
  language: languageCode,
  method: z.enum(['app', 'agent_assisted']),
  ageConfirmed18: z.literal(true),
});

export const dataRequestReq = z.object({
  type: dataRequestType,
  details: z.string().max(2000).optional(),
});

export const setRoleReq = z.object({
  uid: z.string(),
  role: z.enum(['admin', 'zone_manager', 'agent', 'support', 'farmer']),
  zones: z.array(z.string()).max(20).optional(),
  states: z.array(z.string()).max(10).optional(),
});
