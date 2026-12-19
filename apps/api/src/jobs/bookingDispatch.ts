import { MAX_BROADCAST_ROUND, type Booking } from '@anvaddya/shared';
import type { Env } from '../env';
import { firestore } from '../lib/firebase';
import { defaultPush, type PushFn } from './alertSender';
import { DISPATCH, time } from '../bookings/dispatch';
import { Budget, advanceBooking, partnersFor, type BookingFs, type RingResult } from '../bookings/service';

export interface DispatchResult {
  results: RingResult[];
  subrequests: number;
}

/**
 * B17 dispatcher, in the 5-minute cron (§10.1): requested bookings whose round ended ring the next,
 * wider ring; after the last round they go to `dispatch` (console board) and the farmer is told.
 * Cost per run: 1 bookings query (+1 partners query per service, 1 write and 1 users read per
 * booking moved, a push per token), capped by DISPATCH.budget subrequests so the run, shared with
 * weatherScan, stays under the free plan's 50.
 */
export async function runBookingDispatch(
  env: Env,
  opts: { fs?: BookingFs; push?: PushFn; now?: Date; budget?: number } = {},
): Promise<DispatchResult> {
  const fs = opts.fs ?? firestore(env);
  const push = opts.push ?? defaultPush(env);
  const now = opts.now ?? new Date();
  const budget = new Budget(opts.budget ?? DISPATCH.budget);
  const results: RingResult[] = [];
  if (!budget.take(1)) return { results, subrequests: budget.used };
  const open = await fs.query<Booking>('bookings', { where: [['status', 'EQUAL', 'requested']], limit: 50 });
  const due = open.filter((d) => !d.data.roundEndsAt || time(d.data.roundEndsAt) <= now.getTime()).slice(0, DISPATCH.bookingsPerRun);
  const byService = new Map<Booking['service'], Awaited<ReturnType<typeof partnersFor>>>();
  for (const doc of due) {
    if (budget.left() < 2) break;
    try {
      let partners = byService.get(doc.data.service);
      if (!partners && !(doc.data.roundEndsAt && doc.data.broadcastRound >= MAX_BROADCAST_ROUND)) {
        if (!budget.take(1)) break;
        partners = await partnersFor(fs, doc.data.service);
        byService.set(doc.data.service, partners);
      }
      results.push(await advanceBooking(fs, push, doc, now, budget, partners));
    } catch (e) {
      // An accept raced us (precondition): leave it; anything else is retried next run.
      results.push({ bookingId: doc.id, action: 'skipped' });
      if (!(e instanceof Error) || e.name !== 'PreconditionFailed') console.error('bookingDispatch', e instanceof Error ? e.name : 'error');
    }
  }
  return { results, subrequests: budget.used };
}
