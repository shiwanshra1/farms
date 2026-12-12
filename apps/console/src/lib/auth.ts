import { APPROVER_ROLES, authClaims, type AuthClaims, type Role } from '@anvaddya/shared';

export type ConsoleRole = 'admin' | 'zone_manager';

export interface ConsoleIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export type ConsoleAccessState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'no_access'; role: Role | null; email: string | null }
  | {
      status: 'authorized';
      uid: string;
      email: string | null;
      displayName: string | null;
      role: ConsoleRole;
      zones: string[];
    };

export function isConsoleRole(role: Role | undefined | null): role is ConsoleRole {
  return !!role && (APPROVER_ROLES as readonly Role[]).includes(role);
}

/**
 * Pure role guard shared by C01 login, RoleGuard, and unit tests.
 * Only `admin` and `zone_manager` may enter the operations console (BUILD_PLAN B4).
 */
export function evaluateConsoleAccess(
  user: ConsoleIdentity | null,
  rawClaims: Record<string, unknown> | null | undefined,
): ConsoleAccessState {
  if (!user) {
    return { status: 'unauthenticated' };
  }

  const parsed = authClaims.safeParse(rawClaims ?? {});
  if (!parsed.success) {
    return { status: 'no_access', role: null, email: user.email };
  }

  const claims: AuthClaims = parsed.data;
  if (!isConsoleRole(claims.role)) {
    return { status: 'no_access', role: claims.role, email: user.email };
  }

  return {
    status: 'authorized',
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    role: claims.role,
    zones: claims.zones ?? [],
  };
}
