import type { Order } from '@anvaddya/shared';
import type { Env } from '../env';
import { firestore } from '../lib/firebase';
import { defaultPush, type PushFn } from './alertSender';
import { Budget } from '../bookings/service';
import { CASCADE, ms } from '../market/cascade';
import { advanceOrder, type MarketFs, type OrderRing } from '../market/service';

/**
 * B18 order cascade in the 5-minute cron (§9.1, §16.4): placed orders whose 30-minute round ended
 * ring the next, wider round; after k = 4 they go to the team. Runs after the booking dispatcher in
 * the same run and gets what that left of their shared budget, so the run stays under 50.
 * Cost: 1 orders query, then per order D1 queries (not subrequests), ≤ 1 batchGet, 1 write, pushes.
 */
export async function runOrderDispatch(env: Env, opts: { fs?: MarketFs; push?: PushFn; now?: Date; budget?: number } = {}): Promise<{ results: OrderRing[]; subrequests: number }> {
  const fs = opts.fs ?? firestore(env);
  const push = opts.push ?? defaultPush(env);
  const now = opts.now ?? new Date();
  const budget = new Budget(opts.budget ?? 8);
  const results: OrderRing[] = [];
  if (!budget.take(1)) return { results, subrequests: budget.used };
  const open = await fs.query<Order>('orders', { where: [['status', 'EQUAL', 'placed']], limit: 50 });
  const due = open.filter((d) => !d.data.roundEndsAt || ms(d.data.roundEndsAt) <= now.getTime()).slice(0, CASCADE.ordersPerRun);
  for (const doc of due) {
    if (budget.left() < 2) break;
    try {
      results.push(await advanceOrder(fs, env, push, doc, now, budget));
    } catch (e) {
      results.push({ orderId: doc.id, action: 'skipped' });
      if (!(e instanceof Error) || e.name !== 'PreconditionFailed') console.error('orderDispatch', e instanceof Error ? e.name : 'error');
    }
  }
  return { results, subrequests: budget.used };
}
