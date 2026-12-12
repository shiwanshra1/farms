import { createMiddleware } from 'hono/factory';
import type { z } from 'zod';
import type { AppEnv } from '../env';
import { ApiError } from './errors';

/**
 * Parses the JSON body with a schema from `@anvaddya/shared` (400 on failure) and stores the
 * result for `c.req.valid`-style access via `body(c)`.
 */
export function validateJson<S extends z.ZodType>(schema: S) {
  return createMiddleware<AppEnv & { Variables: { body: z.output<S> } }>(async (c, next) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      throw new ApiError(400, 'invalid_json', 'The request body must be JSON.');
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const where = first?.path.length ? `${first.path.join('.')}: ` : '';
      throw new ApiError(400, 'invalid_request', `${where}${first?.message ?? 'Invalid request'}`);
    }
    c.set('body', parsed.data);
    await next();
  });
}
