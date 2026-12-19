/**
 * B18 order cascade (§9.1). Pure settings and steps. Round 0 rings sellers of the picked listings and
 * of matching listings in the buyer's village; rounds 1–3 widen to H3 rings k = 1, 2, 4; after that
 * the order goes to the team (console) and the buyer is told. Operational settings, not agronomy.
 */
export const CASCADE = {
  /** k per round; round 0 is the village (plus the buyer's own cell). */
  ringK: [0, 1, 2, 4] as const,
  roundMinutes: 30,
  /** Orders looked at per dispatcher run. */
  ordersPerRun: 5,
} as const;

export const LAST_ROUND = CASCADE.ringK.length - 1;

type Instant = Date | string | { seconds: number; nanoseconds?: number };
export const ms = (t: Instant | undefined): number => {
  if (!t) return 0;
  if (t instanceof Date) return t.getTime();
  if (typeof t === 'string') return Date.parse(t) || 0;
  return t.seconds * 1000;
};

/** What the dispatcher does with a placed order now. */
export function orderStep(o: { status: string; round: number; roundEndsAt?: Instant }, now: Date): 'wait' | 'ring' | 'team' {
  if (o.status !== 'placed') return 'wait';
  if (o.roundEndsAt && ms(o.roundEndsAt) > now.getTime()) return 'wait';
  return o.roundEndsAt && o.round >= LAST_ROUND ? 'team' : 'ring';
}

export const roundEnd = (now: Date) => new Date(now.getTime() + CASCADE.roundMinutes * 60_000);
