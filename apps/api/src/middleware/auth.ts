import { createMiddleware } from 'hono/factory';
import { InvalidTokenError, verifyIdToken } from '@anvaddya/server';
import type { Role } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firebaseConfig } from '../lib/firebase';

/** `fb` auth (TRD §9): a valid Firebase ID token, else 401. Sets `c.var.user`. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match?.[1]) throw new ApiError(401, 'unauthenticated', 'Sign in first.');
  try {
    c.set('user', await verifyIdToken(firebaseConfig(c.env), match[1]));
  } catch (err) {
    if (err instanceof InvalidTokenError) throw new ApiError(401, 'invalid_token', 'Your session has expired. Sign in again.');
    throw err;
  }
  await next();
});

/** Role check after `requireAuth`: 403 unless the token's `role` claim is one of `roles`. */
export const requireRole = (...roles: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const role = c.get('user').role;
    if (!role || !roles.includes(role)) {
      throw new ApiError(403, 'forbidden', 'You do not have access to this.');
    }
    await next();
  });

export const requireStaff = requireRole('agent', 'zone_manager', 'admin');
export const requireAdmin = requireRole('admin');
