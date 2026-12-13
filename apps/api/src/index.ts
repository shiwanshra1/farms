import { createApp } from './app';
import type { Env } from './env';
import { runMandiImport } from './jobs/mandiImport';
import { runDaily } from './jobs/serviceRequestNotify';
import { refreshActiveCells, runWeatherScan } from './jobs/weatherScan';
import { runAlertSender } from './jobs/alertSender';
import { runHomeBuilder } from './jobs/homeBuilder';

const app = createApp();

/** Cron schedules (wrangler.jsonc "triggers"; TRD §10). */
export const CRONS = { mandiImport: '0 13 * * *', daily: '0 21 * * *', weatherScan: '*/5 * * * *', alertSender: '*/10 * * * *', homeBuilder: '30 0 * * *' } as const;

const logFail = (job: string) => (e: unknown) => console.error(`${job} failed`, e instanceof Error ? e.message.slice(0, 120) : 'error');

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
      // Once a day: the H3 cells that have plots (cell centres only).
      ctx.waitUntil(refreshActiveCells(env).then(() => undefined, logFail('refreshActiveCells')));
    }
    if (event.cron === CRONS.weatherScan) {
      ctx.waitUntil(runWeatherScan(env).then(() => undefined, logFail('weatherScan')));
    }
    if (event.cron === CRONS.alertSender) {
      // When no alerts went out, continue an unfinished homeBuilder pass (a no-op without a
      // cursor): both share this run's 50 subrequests, so never both at full size.
      ctx.waitUntil(
        runAlertSender(env)
          .then((sent) => (sent.length ? undefined : runHomeBuilder(env)), logFail('alertSender'))
          .then(() => undefined, logFail('homeBuilder')),
      );
    }
    if (event.cron === CRONS.homeBuilder) {
      ctx.waitUntil(runHomeBuilder(env, { start: true }).then(() => undefined, logFail('homeBuilder')));
    }
  },
} satisfies ExportedHandler<Env>;
