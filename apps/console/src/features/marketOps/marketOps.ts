import { ORDER_STATUSES, type LedgerEntry, type Order } from '@anvaddya/shared';

/** K4 Marketplace (§14): orders by status, stuck orders, seller fees due. */
export type BoardOrder = Pick<Order, 'status' | 'items' | 'round' | 'offeredTo'> & Partial<Pick<Order, 'roundEndsAt' | 'sellerFarmerId' | 'totalRs' | 'acceptedAt'>> & { id: string; createdAt?: unknown };
export type BoardLedger = Pick<LedgerEntry, 'partyKind' | 'partyId' | 'source' | 'sourceId' | 'grossRs' | 'feeRs' | 'status' | 'weekOf'> & { id: string };

export const ORDER_FILTERS = ['placed', 'team', ...ORDER_STATUSES.filter((s) => s !== 'placed' && s !== 'team')] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

const ms = (v: unknown): number => {
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: unknown }).toMillis === 'function') return (v as { toMillis: () => number }).toMillis();
  return 0;
};

/**
 * Stuck: handed to the team (no seller accepted in every ring), or still placed after its ring
 * ended. Staff call the buyer or find a seller.
 */
export function isStuck(o: Pick<BoardOrder, 'status' | 'roundEndsAt'>, now: Date): boolean {
  if (o.status === 'team') return true;
  return o.status === 'placed' && !!o.roundEndsAt && ms(o.roundEndsAt) < now.getTime();
}

/** Fees due per seller or partner, biggest first. */
export function dueBySeller(rows: BoardLedger[]): { partyId: string; partyKind: BoardLedger['partyKind']; feeRs: number; count: number }[] {
  const m = new Map<string, { partyId: string; partyKind: BoardLedger['partyKind']; feeRs: number; count: number }>();
  for (const r of rows) {
    if (r.status !== 'due') continue;
    const cur = m.get(r.partyId) ?? { partyId: r.partyId, partyKind: r.partyKind, feeRs: 0, count: 0 };
    cur.feeRs += r.feeRs;
    cur.count += 1;
    m.set(r.partyId, cur);
  }
  return [...m.values()].sort((a, b) => b.feeRs - a.feeRs);
}
