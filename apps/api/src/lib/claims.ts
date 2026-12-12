import type { VerifiedUser } from '@anvaddya/server';
import type { AuthClaims } from '@anvaddya/shared';

/** The claims we own, in a stable shape for comparison and for setCustomClaims. */
export function normalizeClaims(c: Partial<AuthClaims>): AuthClaims {
  return {
    role: c.role ?? 'farmer',
    ...(c.farmerId ? { farmerId: c.farmerId } : {}),
    ...(c.zones?.length ? { zones: [...c.zones].sort() } : {}),
  };
}

export function sameClaims(token: VerifiedUser, want: AuthClaims): boolean {
  const have = normalizeClaims({
    ...(token.role ? { role: token.role } : {}),
    ...(token.farmerId ? { farmerId: token.farmerId } : {}),
    ...(token.zones ? { zones: token.zones } : {}),
  });
  return token.role !== undefined && JSON.stringify(have) === JSON.stringify(normalizeClaims(want));
}

/** New farmer ids: short, URL-safe, not guessable. */
export const newFarmerId = (): string => `f_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
