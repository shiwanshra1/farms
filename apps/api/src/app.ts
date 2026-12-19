import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv, Env } from './env';
import { ApiError, errorBody } from './lib/errors';
import { reportError } from './lib/sentry';
import { admin } from './routes/admin';
import { adminMl } from './routes/adminMl';
import { auth } from './routes/auth';
import { content } from './routes/content';
import { plans } from './routes/plans';
import { mandi } from './routes/mandi';
import { bookings } from './routes/bookings';
import { adminPartners, partners } from './routes/partners';
import { market } from './routes/market';
import { adminLand, land } from './routes/land';
import { serviceRequests } from './routes/serviceRequests';
import { health } from './routes/health';
import { risk, weather } from './routes/risk';
import { home } from './routes/home';
import { places } from './routes/places';
import { me } from './routes/me';
import { waAuth, whatsapp } from './routes/whatsapp';

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use(
    '/v1/*',
    cors({
      origin: (origin, c) => {
        // cors() types `c` loosely, so name the bindings type here.
        const list: string = (c.env as Env).ALLOWED_ORIGINS ?? '';
        const allowed = list
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);
        return allowed.includes(origin) ? origin : null;
      },
      allowHeaders: ['authorization', 'content-type'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      maxAge: 600,
    }),
  );

  app.route('/v1/health', health);
  app.route('/v1/auth/wa', waAuth);
  app.route('/v1/auth', auth);
  app.route('/v1/whatsapp', whatsapp);
  app.route('/v1/admin/ml', adminMl);
  app.route('/v1/admin', admin);
  app.route('/v1/content', content);
  app.route('/v1/plans', plans);
  app.route('/v1/mandi', mandi);
  app.route('/v1/service-requests', serviceRequests);
  app.route('/v1/bookings', bookings);
  app.route('/v1/partners', partners);
  app.route('/v1/admin/partners', adminPartners);
  app.route('/v1', market);
  app.route('/v1/land', land);
  app.route('/v1/admin/land', adminLand);
  app.route('/v1/risk', risk);
  app.route('/v1/weather', weather);
  app.route('/v1/home', home);
  app.route('/v1/places', places);
  app.route('/v1/me', me);

  app.notFound((c) => c.json(errorBody('not_found', 'No such route.'), 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json(errorBody(err.code, err.message), err.status);
    // Never log request bodies or tokens: they can hold personal data (AGENTS.md).
    console.error('Unhandled error', err instanceof Error ? err.name : typeof err);
    const report = reportError(
      c.env,
      err,
      `${c.req.method} ${new URL(c.req.url).pathname.replace(/[^/]{16,}/g, ':id')}`,
    );
    try {
      c.executionCtx.waitUntil(report);
    } catch {
      // No execution context (tests, Node dev server): the report runs on its own.
    }
    return c.json(errorBody('internal', 'Something went wrong. Try again.'), 500);
  });

  return app;
}
