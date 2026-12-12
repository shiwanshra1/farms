import { createApp } from './app';
import type { Env } from './env';
import { runMandiImport } from './jobs/mandiImport';
import { runDaily } from './jobs/serviceRequestNotify';

const app = createApp();

/** Cron schedules (wrangler.jsonc "triggers"; TRD §10). */
export const CRONS = { mandiImport: '0 13 * * *', daily: '0 21 * * *' } as const;

export default {
  fetch: app.fetch,
  scheduled: (event, env, ctx) => {
    if (event.cron === CRONS.mandiImport) {
      ctx.waitUntil(
        // Each run is recorded in D1 job_runs; only a failure before that is logged.
        runMandiImport(env).catch((e: unknown) => console.error('mandiImport failed', e instanceof Error ? e.message : 'error')),
      );
    }
    if (event.cron === CRONS.daily) {
      ctx.waitUntil(runDaily(env).catch((e: unknown) => console.error('daily failed', e instanceof Error ? e.name : 'error')));
    }
  },
} satisfies ExportedHandler<Env>;
