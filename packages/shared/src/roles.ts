import { z } from 'zod';

/**
 * Roles. Four are live in v1; partner and call-center get a login later.
 * Staff roles are Firebase custom claims set only by the API Worker.
 */
export const ROLES = ['admin', 'zone_manager', 'agent', 'farmer', 'partner', 'support'] as const;
export const role = z.enum(ROLES);
export type Role = z.infer<typeof role>;

export const STAFF_ROLES: readonly Role[] = ['admin', 'zone_manager', 'agent', 'support'];
export const LIVE_ROLES: readonly Role[] = ['admin', 'zone_manager', 'agent', 'farmer'];

/**
 * Shape of the custom claims on a Firebase ID token. Keep it small: Firebase
 * caps custom claims at 1,000 bytes, so large zone lists live in users/{uid}.
 */
export const authClaims = z.object({
  role,
  /** The farmers/{farmerId} this login owns (farmers only). */
  farmerId: z.string().optional(),
  /** Zones a zone manager or agent works in (at most ~20). */
  zones: z.array(z.string()).max(20).optional(),
  /** State heads see a whole state. */
  states: z.array(z.string()).max(10).optional(),
});
export type AuthClaims = z.infer<typeof authClaims>;

export function isStaff(r: Role | undefined): boolean {
  return !!r && STAFF_ROLES.includes(r);
}
