import { z } from 'zod';

/**
 * Login roles (TRD §6.4). Phase 2 adds `partner` (workers, machine owners, drone operators,
 * experts; same app, role-based) and `buyer` (marketplace buyers who do not farm).
 * Staff roles are Firebase custom claims set only by the API Worker.
 */
export const ROLES = ['farmer', 'agent', 'zone_manager', 'admin', 'partner', 'buyer'] as const;
export const role = z.enum(ROLES);
export type Role = z.infer<typeof role>;

export const STAFF_ROLES: readonly Role[] = ['agent', 'zone_manager', 'admin'];

/** Roles that may approve recommendations and risk alerts. */
export const APPROVER_ROLES: readonly Role[] = ['zone_manager', 'admin'];

/**
 * Custom claims on a Firebase ID token. Firebase caps claims at 1,000 bytes,
 * so the zone list stays short.
 */
export const authClaims = z.object({
  role,
  /** The farmers/{farmerId} this login owns (farmers only). */
  farmerId: z.string().optional(),
  /** Zones an agent or zone manager works in. */
  zones: z.array(z.string()).max(20).optional(),
  /** The partners/{partnerId} this login is (partners only; set by staff on verification, C17). */
  partnerId: z.string().optional(),
});
export type AuthClaims = z.infer<typeof authClaims>;

/**
 * The roles one person can hold together and switch between in the app (founder, 19 Dec): farmer,
 * buyer and farm worker (`partner`). The claim `role` is the one in use; users/{uid}.roles lists
 * all of them. Staff roles are never switched in the app.
 */
export const PERSONAS = ['farmer', 'buyer', 'partner'] as const;
export const persona = z.enum(PERSONAS);
export type Persona = z.infer<typeof persona>;
export const isPersona = (r: string | undefined): r is Persona => !!r && (PERSONAS as readonly string[]).includes(r);

export function isStaff(r: Role | undefined): boolean {
  return !!r && STAFF_ROLES.includes(r);
}

export function canApprove(r: Role | undefined): boolean {
  return !!r && APPROVER_ROLES.includes(r);
}
