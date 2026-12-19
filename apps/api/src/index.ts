import { runBookingDispatch } from './jobs/bookingDispatch';
import { runOrderDispatch } from './jobs/orderDispatch';
import { DISPATCH } from './bookings/dispatch';
import { createApp } from './app';
import type { Env } from './env';
import { runMandiImport } from './jobs/mandiImport';
import { runDaily } from './jobs/serviceRequestNotify';
import { refreshActiveCells, runWeatherScan } from './jobs/weatherScan';
import { runAlertSender } from './jobs/alertSender';
import { runHomeBuilder } from './jobs/homeBuilder';
import { reportError } from './lib/sentry';

const app = createApp();

/** Cron schedules (wrangler.jsonc "triggers"; TRD §10). */
export const CRONS = { mandiImport: '0 13 * * *', daily: '0 21 * * *', weatherScan: '*/5 * * * *', alertSender: '*/10 * * * *', homeBuilder: '30 0 * * *' } as const;

let cronEnv: Env | null = null;
const logFail = (job: string) => (e: unknown): Promise<void> => {
  console.error(`${job} failed`, e instanceof Error ? e.name : 'error');
  return cronEnv ? reportError(cronEnv, e, `cron ${job}`) : Promise.resolve();
};

export default {
  fetch: app.fetch,
  scheduled: (event, env, ctx) => {
    cronEnv = env;
    if (event.cron === CRONS.mandiImport) {
      ctx.waitUntil(
        // Each run is recorded in D1 job_runs; only a failure before that is logged.
        runMandiImport(env, { start: true }).then(() => undefined, logFail('mandiImport')),
      );
    }
    if (event.cron === CRONS.daily) {
      ctx.waitUntil(runDaily(env).then(() => undefined, logFail('daily')));
      // Once a day: the H3 cells that have plots (cell centres only).
      ctx.waitUntil(refreshActiveCells(env).then(() => undefined, logFail('refreshActiveCells')));
    }
    if (event.cron === CRONS.weatherScan) {
      // B17: the booking dispatcher shares this run (its own budget keeps the run under 50).
      // B18: the order cascade follows in the same run with what bookings left of their 15.
      ctx.waitUntil(
        runBookingDispatch(env)
          .then((r) => runOrderDispatch(env, { budget: Math.max(0, DISPATCH.budget - r.subrequests) }), logFail('bookingDispatch'))
          .then(() => undefined, logFail('orderDispatch')),
      );
      ctx.waitUntil(runWeatherScan(env).then(() => undefined, logFail('weatherScan')));
    }
    if (event.cron === CRONS.alertSender) {
      // When no alerts went out, continue an unfinished homeBuilder pass (a no-op without a
      // cursor): both share this run's 50 subrequests, so never both at full size.
      ctx.waitUntil(
        runAlertSender(env)
          .then((sent) => (sent.length ? undefined : runHomeBuilder(env)), logFail('alertSender'))
          .then(() => undefined, logFail('homeBuilder'))
          // Then one slice of an unfinished mandi import (a no-op without a cursor; UX 1.1 §8.1).
          .then(() => runMandiImport(env))
          .then(() => undefined, logFail('mandiImport')),
      );
    }
    if (event.cron === CRONS.homeBuilder) {
      ctx.waitUntil(runHomeBuilder(env, { start: true }).then(() => undefined, logFail('homeBuilder')));
    }
  },
} satisfies ExportedHandler<Env>;
