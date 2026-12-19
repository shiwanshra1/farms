import type { VerifiedUser } from '@anvaddya/server';
import type { AuthClaims } from '@anvaddya/shared';

/** The claims we own, in a stable shape for comparison and for setCustomClaims. */
export function normalizeClaims(c: Partial<AuthClaims>): AuthClaims {
  return {
    role: c.role ?? 'farmer',
    ...(c.farmerId ? { farmerId: c.farmerId } : {}),
    ...(c.zones?.length ? { zones: [...c.zones].sort() } : {}),
    ...(c.role === 'partner' && c.partnerId ? { partnerId: c.partnerId } : {}),
  };
}

/** A login that farms: a farmer, or a partner who is also a farmer (A28/A29). */
export const farmerIdOf = (user: Pick<VerifiedUser, 'role' | 'farmerId'>): string | undefined =>
  user.role === 'farmer' || user.role === 'partner' ? user.farmerId : undefined;

export function sameClaims(token: VerifiedUser, want: AuthClaims): boolean {
  const have = normalizeClaims({
    ...(token.role ? { role: token.role } : {}),
    ...(token.farmerId ? { farmerId: token.farmerId } : {}),
    ...(token.zones ? { zones: token.zones } : {}),
    ...(token.partnerId ? { partnerId: token.partnerId } : {}),
  });
  return token.role !== undefined && JSON.stringify(have) === JSON.stringify(normalizeClaims(want));
}

/** New farmer ids: short, URL-safe, not guessable. */
export const newFarmerId = (): string => `f_${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
