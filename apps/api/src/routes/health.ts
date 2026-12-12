import { Hono } from 'hono';
import type { AppEnv } from '../env';

export const API_VERSION = '0.1.0';

/** `GET /v1/health`: no auth, no Firebase or D1 calls, so it costs nothing. */
export const health = new Hono<AppEnv>().get('/', (c) =>
  c.json({ ok: true, service: 'anvaddya-api', version: API_VERSION, time: new Date().toISOString() }),
);
