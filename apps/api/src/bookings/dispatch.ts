import { gridDisk } from 'h3-js';
import { MAX_BROADCAST_ROUND, type Booking, type Partner } from '@anvaddya/shared';

/**
 * B17 broadcast and cascade (§10.1). Pure. A booking rings the nearest partners first; if nobody
 * accepts within a round, the ring widens; after the last round it goes to the console dispatch
 * board. Settings are operational (not agronomy).
 */
export const DISPATCH = {
  /** H3 res-7 ring size per round (k=0 is the booking's own cell, ≈ 5 km²; k=4 reaches ≈ 10 km). */
  ringK: [0, 1, 2, 4] as const,
  roundMinutes: 10,
  /** Partners rung per round. */
  perRound: 10,
  /**
   * Subrequests the dispatcher may use in one 5-minute run. weatherScan shares the run and needs at
   * most ~31 (10 cells × 3 + a token), so 15 here keeps the run under the free plan's 50.
   */
  budget: 15,
  /** Bookings looked at per run. */
  bookingsPerRun: 5,
} as const;

type PartnerDoc = { id: string; data: Pick<Partner, 'status' | 'available' | 'skills' | 'machines' | 'serviceCells'> & { rating?: { avg: number; count: number } | undefined; jobsDone?: number | undefined } };
type Instant = Date | string | { seconds: number; nanoseconds: number };
type BookingLike = Pick<Booking, 'service' | 'h3Cell' | 'machineType' | 'offeredTo' | 'broadcastRound' | 'status'> & { roundEndsAt?: Instant | undefined };

/** The cells within round `round`'s ring of the booking's cell. */
export function ringCells(cell: string, round: number): Set<string> {
  const k = DISPATCH.ringK[Math.min(round, DISPATCH.ringK.length - 1)]!;
  try {
    return new Set(gridDisk(cell, k));
  } catch {
    return new Set([cell]);
  }
}

/**
 * Who to ring this round: verified (`active`), available, with the skill (and the machine, for
 * equipment), serving a cell in the ring, and not rung before. Best rated and most experienced first.
 */
export function pickPartners(b: BookingLike, partners: readonly PartnerDoc[], round: number, max: number = DISPATCH.perRound): string[] {
  const ring = ringCells(b.h3Cell, round);
  const already = new Set(b.offeredTo);
  return partners
    .filter(
      (p) =>
        p.data.status === 'active' &&
        p.data.available === true &&
        p.data.skills.includes(b.service) &&
        (b.service !== 'equipment' || !b.machineType || (p.data.machines ?? []).includes(b.machineType)) &&
        !already.has(p.id) &&
        (p.data.serviceCells ?? []).some((c) => ring.has(c)),
    )
    .sort(
      (a, z) =>
        (z.data.rating?.avg ?? 0) - (a.data.rating?.avg ?? 0) ||
        (z.data.jobsDone ?? 0) - (a.data.jobsDone ?? 0) ||
        a.id.localeCompare(z.id),
    )
    .slice(0, max)
    .map((p) => p.id);
}

export const time = (v: Instant | undefined) =>
  v === undefined ? 0 : typeof v === 'string' ? Date.parse(v) : v instanceof Date ? v.getTime() : v.seconds * 1000 + Math.floor(v.nanoseconds / 1e6);

/** What the dispatcher does with a requested booking now. */
export function nextStep(b: BookingLike, now: Date): 'wait' | 'ring' | 'dispatch' {
  if (b.status !== 'requested') return 'wait';
  // Never rung yet (the farmer's broadcast call failed): ring round 0 now.
  if (!b.roundEndsAt) return 'ring';
  if (time(b.roundEndsAt) > now.getTime()) return 'wait';
  return b.broadcastRound >= MAX_BROADCAST_ROUND ? 'dispatch' : 'ring';
}

export const roundEnd = (now: Date) => new Date(now.getTime() + DISPATCH.roundMinutes * 60_000);
