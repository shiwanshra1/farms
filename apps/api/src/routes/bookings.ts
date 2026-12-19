import { Hono } from 'hono';
import { id as idSchema, isStaff, path, type Booking } from '@anvaddya/shared';
import type { AppEnv } from '../env';
import { ApiError } from '../lib/errors';
import { firestore } from '../lib/firebase';
import { requireAuth } from '../middleware/auth';
import { defaultPush } from '../jobs/alertSender';
import { Budget, BookingError, acceptBooking, advanceBooking } from '../bookings/service';

/**
 * B17 bookings (§10.1). The phone creates the `bookings` doc (A27), then calls broadcast to ring
 * round 0 at once; the 5-minute dispatcher widens the ring after that. Partners accept here so the
 * first accept wins (updateTime precondition).
 */
export const bookings = new Hono<AppEnv>();

const bookingId = (raw: string) => {
  const id = idSchema.safeParse(raw);
  if (!id.success) throw new ApiError(400, 'invalid_id', 'Check the booking id.');
  return id.data;
};
const rethrow = (e: unknown): never => {
  if (e instanceof BookingError) throw new ApiError(e.status, e.code, e.message);
  throw e;
};

/** Round 0 now. Cost: 1 booking read, 1 partners query, 1 write, 1 users read, a push per token. */
bookings.post('/:id/broadcast', requireAuth, async (c) => {
  const user = c.get('user');
  const id = bookingId(c.req.param('id'));
  const fs = firestore(c.env);
  const doc = await fs.get<Booking>(path.booking(id));
  if (!doc) throw new ApiError(404, 'not_found', 'No such booking.');
  if (!isStaff(user.role) && !(user.role === 'farmer' && user.farmerId === doc.data.farmerId))
    throw new ApiError(403, 'forbidden', 'You do not have access to this.');
  // Already rung (or past requested): the dispatcher owns it from here.
  if (doc.data.status !== 'requested' || doc.data.roundEndsAt)
    return c.json({ id, status: doc.data.status, round: doc.data.broadcastRound });
  const r = await advanceBooking(fs, defaultPush(c.env), doc, new Date(), new Budget(30)).catch(rethrow);
  return c.json({ id, status: 'requested', round: r.round ?? 0, offered: r.offered?.length ?? 0 });
});

/** A partner accepts a job offered to them. 1 partner query, 1 read, 1 write (or 409 taken). */
bookings.post('/:id/accept', requireAuth, async (c) => {
  const user = c.get('user');
  if (user.role !== 'partner') throw new ApiError(403, 'forbidden', 'Only partners accept jobs.');
  const id = bookingId(c.req.param('id'));
  const r = await acceptBooking(firestore(c.env), id, user.uid, new Date()).catch(rethrow);
  return c.json({ id, ...r });
});
