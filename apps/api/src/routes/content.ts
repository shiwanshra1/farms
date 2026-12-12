import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { CONTENT_BUNDLE_KEY, CONTENT_VERSION_KEY } from '../content/bundle';

/**
 * `GET /v1/content/bundle` (B3). Public: the bundle is the same for everyone and holds no
 * personal data. ETag = content version, so a phone that already has it costs 1 KV read and gets
 * a 304; a new version costs 2 KV reads. No Firebase calls.
 */
export const content = new Hono<AppEnv>().get('/bundle', async (c) => {
  const version = await c.env.KV.get(CONTENT_VERSION_KEY);
  if (!version) throw new ApiError(503, 'content_unavailable', 'No content bundle has been published yet.');
  const etag = `"${version}"`;
  const headers = { ETag: etag, 'Cache-Control': 'public, max-age=300' };
  const sent = c.req.header('if-none-match');
  if (sent && sent.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) {
    return c.body(null, 304, headers);
  }
  const body = await c.env.KV.get(CONTENT_BUNDLE_KEY);
  if (!body) throw new ApiError(503, 'content_unavailable', 'No content bundle has been published yet.');
  return c.body(body, 200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
});
