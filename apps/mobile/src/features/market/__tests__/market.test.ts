import { contactOpen, draftToReq, filterCatalogue, groupCatalogue, itemChoices, itemName, listingDates, myRole, ringKm, type Draft } from '../market';

const today = new Date('2026-12-19T06:00:00Z');
const draft = (p: Partial<Draft> = {}): Draft => ({ category: 'produce', itemKey: 'wheat', cropId: 'wheat', plotId: 'p1', quantity: '20', unit: 'qtl', price: '2400', organic: false, delivery: 'pickup', ...p });

describe('A31 market logic', () => {
  it('a draft becomes a listing request with two weeks on offer and the field it came from', () => {
    const r = draftToReq(draft({ quantity: '1,200' }), today);
    expect(r).toEqual({ ok: true, req: expect.objectContaining({ category: 'produce', itemKey: 'wheat', plotId: 'p1', quantity: 1200, priceRsPerUnit: 2400, availableFrom: '2026-12-19', availableTo: '2027-01-02', delivery: 'pickup', radiusKm: 10, organic: false }) });
    expect(listingDates(today)).toEqual({ availableFrom: '2026-12-19', availableTo: '2027-01-02' });
  });
  it('refuses a missing item, no quantity and prices that are not whole rupees', () => {
    expect(draftToReq(draft({ itemKey: '' }), today)).toEqual({ ok: false, error: 'market.err.item' });
    expect(draftToReq(draft({ quantity: '0' }), today)).toEqual({ ok: false, error: 'market.err.qty' });
    expect(draftToReq(draft({ quantity: 'abc' }), today)).toEqual({ ok: false, error: 'market.err.qty' });
    expect(draftToReq(draft({ price: '24.5' }), today)).toEqual({ ok: false, error: 'market.err.price' });
    expect(draftToReq(draft({ price: '' }), today)).toEqual({ ok: false, error: 'market.err.price' });
  });
  it('catalogue: produce first, nearest then cheapest first', () => {
    const it = (id: string, category: 'produce' | 'byproduct', ring: number, price: number) => ({ id, category, itemKey: 'x', quantity: 1, unit: 'kg' as const, priceRsPerUnit: price, availableFrom: '2026-12-19', availableTo: '2026-12-30', delivery: 'pickup' as const, organic: false, village: 'V', ring });
    const g = groupCatalogue([it('a', 'byproduct', 0, 5), it('b', 'produce', 2, 10), it('c', 'produce', 0, 30), it('d', 'produce', 0, 20)]);
    expect(g.map((x) => [x.category, x.items.map((i) => i.id)])).toEqual([['produce', ['d', 'c', 'b']], ['byproduct', ['a']]]);
    expect(ringKm(0)).toBe(1);
    expect(ringKm(4)).toBe(10);
  });
  it('item picks once each by name, and filtering by item or typed word (0.3.2)', () => {
    const it = (id: string, itemKey: string) => ({ id, category: 'produce' as const, itemKey, quantity: 1, unit: 'kg' as const, priceRsPerUnit: 1, availableFrom: '2026-12-19', availableTo: '2026-12-30', delivery: 'pickup' as const, organic: false, village: 'V', ring: 0 });
    const names: Record<string, string> = { onion: 'प्याज़', tomato: 'टमाटर', straw: 'भूसा' };
    const nameOf = (k: string) => names[k] ?? k;
    const items = [it('a', 'tomato'), it('b', 'onion'), it('c', 'onion'), it('d', 'straw')];
    expect(itemChoices(items, nameOf).map((c) => c.itemKey)).toEqual(['onion', 'tomato', 'straw'].sort((x, y) => nameOf(x).localeCompare(nameOf(y))));
    expect(filterCatalogue(items, { itemKey: 'onion', text: '' }, nameOf).map((i) => i.id)).toEqual(['b', 'c']);
    expect(filterCatalogue(items, { itemKey: null, text: ' प्याज़ ' }, nameOf).map((i) => i.id)).toEqual(['b', 'c']);
    expect(filterCatalogue(items, { itemKey: null, text: 'ONI' }, nameOf).map((i) => i.id)).toEqual(['b', 'c']);
    expect(filterCatalogue(items, { itemKey: 'tomato', text: 'oni' }, nameOf)).toEqual([]);
    expect(filterCatalogue(items, { itemKey: null, text: '' }, nameOf)).toHaveLength(4);
  });
  it('my role on an order, and contact only after accept', () => {
    const o = { buyerUid: 'u1', status: 'placed', offeredTo: ['f1', 'f2'] };
    expect(myRole(o, { uid: 'u1', farmerId: 'f9' })).toBe('buyer');
    expect(myRole(o, { uid: 'u2', farmerId: 'f2' })).toBe('offered');
    expect(myRole({ ...o, status: 'accepted', sellerFarmerId: 'f1' }, { uid: 'u2', farmerId: 'f1' })).toBe('seller');
    expect(myRole({ ...o, status: 'accepted', sellerFarmerId: 'f1' }, { uid: 'u3', farmerId: 'f2' })).toBe('other');
    expect(contactOpen('placed')).toBe(false);
    expect(contactOpen('team')).toBe(false);
    expect(contactOpen('accepted')).toBe(true);
    expect(contactOpen('paid')).toBe(true);
  });
  it('item names: byproducts from i18n, crops from content', () => {
    const t = (k: string) => `T:${k}`;
    expect(itemName('straw', t, () => null)).toBe('T:market.items.straw');
    expect(itemName('wheat', t, (id) => (id === 'wheat' ? 'Wheat' : null))).toBe('Wheat');
    expect(itemName('odd', t, () => null)).toBe('odd');
  });
});
