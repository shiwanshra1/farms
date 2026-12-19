import { describe, expect, it } from 'vitest';
import { buyerCanCancel, buyerCanRate, catalogueItem, listingReq, ORDER_SELLER_NEXT, orderReq, orderTotal } from '../src';

describe('B18 marketplace contracts', () => {
  it('seller steps are forward only and stop at paid', () => {
    expect(ORDER_SELLER_NEXT.accepted).toBe('ready');
    expect(ORDER_SELLER_NEXT.handed_over).toBe('paid');
    expect(ORDER_SELLER_NEXT.paid).toBeUndefined();
    expect(ORDER_SELLER_NEXT.placed).toBeUndefined();
  });
  it('buyer cancel and rate windows', () => {
    expect(['placed', 'team', 'accepted'].map((s) => buyerCanCancel(s as never))).toEqual([true, true, false]);
    expect(['handed_over', 'paid', 'ready'].map((s) => buyerCanRate(s as never))).toEqual([true, true, false]);
  });
  it('total from listed prices, whole rupees', () => {
    expect(orderTotal([{ qty: 2.5, priceRsPerUnit: 30 }, { qty: 1, priceRsPerUnit: 1999 }])).toBe(2074);
  });
  it('catalogue items carry no seller identity or exact place (schema strips them)', () => {
    const r = catalogueItem.parse({ id: 'l1', category: 'produce', itemKey: 'tomato', quantity: 5, unit: 'kg', priceRsPerUnit: 20, availableFrom: '2026-12-19', availableTo: '2026-12-25', delivery: 'pickup', organic: false, village: 'Rampur', ring: 1, sellerFarmerId: 'f1', phone: '+91', lat: 1 });
    expect(Object.keys(r).sort()).toEqual(['availableFrom', 'availableTo', 'category', 'delivery', 'id', 'itemKey', 'organic', 'priceRsPerUnit', 'quantity', 'ring', 'unit', 'village']);
  });
  it('listing and order requests validate', () => {
    expect(listingReq.safeParse({ category: 'produce', itemKey: 'tomato', quantity: 50, unit: 'kg', priceRsPerUnit: 20, availableFrom: '2026-12-19', availableTo: '2026-12-25', delivery: 'pickup', radiusKm: 10 }).success).toBe(true);
    expect(orderReq.safeParse({ items: [{ listingId: 'l1', qty: 2 }], buyerCell: '87283472bffffff', buyerName: 'Asha', buyerPhone: '+919800000001' }).success).toBe(true);
    expect(orderReq.safeParse({ items: [], buyerCell: 'x', buyerName: '', buyerPhone: '1' }).success).toBe(false);
  });
});
