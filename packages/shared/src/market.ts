import type { ORDER_STATUSES } from './models/phase2';

type OrderStatus = (typeof ORDER_STATUSES)[number];

/** §9.1 seller steps after accept, forward only: accepted → ready → handed over → paid. */
export const ORDER_SELLER_NEXT: Partial<Record<OrderStatus, OrderStatus>> = { accepted: 'ready', ready: 'handed_over', handed_over: 'paid' };

/** The buyer may cancel before a seller accepts (or while the team looks), and rate after hand-over. */
export const buyerCanCancel = (s: OrderStatus) => s === 'placed' || s === 'team';
export const buyerCanRate = (s: OrderStatus) => s === 'handed_over' || s === 'paid';

/** Whole-rupee order estimate from the listed prices (the seller may agree a different price). */
export const orderTotal = (lines: { qty: number; priceRsPerUnit: number }[]): number => Math.round(lines.reduce((s, l) => s + l.qty * l.priceRsPerUnit, 0));

/** An order still waiting for a seller (the cascade works on these). */
export const orderOpen = (s: OrderStatus) => s === 'placed';
