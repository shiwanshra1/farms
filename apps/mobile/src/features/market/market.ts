import { addDays, format } from 'date-fns';
import { listingReq, type CatalogueItem, type ListingReq } from '@anvaddya/shared';

/** §9.3 byproducts and the unit each starts with. Item keys are names in i18n (`market.items.*`). */
export const BYPRODUCTS = ['straw', 'husk', 'manure', 'compost', 'dung_cakes', 'seeds'] as const;
export type Byproduct = (typeof BYPRODUCTS)[number];
export const BYPRODUCT_UNIT: Record<Byproduct, ListingReq['unit']> = { straw: 'qtl', husk: 'qtl', manure: 'tonne', compost: 'qtl', dung_cakes: 'piece', seeds: 'kg' };
export const PRODUCE_UNITS = ['kg', 'qtl', 'dozen', 'piece'] as const satisfies readonly ListingReq['unit'][];
export const BYPRODUCT_UNITS = ['kg', 'qtl', 'tonne', 'bundle', 'piece'] as const satisfies readonly ListingReq['unit'][];

/** A listing is on offer for two weeks unless the seller changes it. */
export const LISTING_DAYS = 14;
export const listingDates = (today: Date) => ({ availableFrom: format(today, 'yyyy-MM-dd'), availableTo: format(addDays(today, LISTING_DAYS), 'yyyy-MM-dd') });

export interface Draft {
  category: ListingReq['category'];
  itemKey: string;
  cropId?: string;
  plotId?: string;
  quantity: string;
  unit: ListingReq['unit'];
  price: string;
  organic: boolean;
  delivery: ListingReq['delivery'];
}

const num = (s: string) => Number(s.replace(/,/g, '').trim());

/** The form as a request, or the i18n key of the first problem. */
export function draftToReq(d: Draft, today: Date): { ok: true; req: ListingReq } | { ok: false; error: 'market.err.item' | 'market.err.qty' | 'market.err.price' } {
  if (!d.itemKey) return { ok: false, error: 'market.err.item' };
  const quantity = num(d.quantity);
  if (!(quantity > 0) || quantity > 1_000_000) return { ok: false, error: 'market.err.qty' };
  const price = num(d.price);
  if (!Number.isInteger(price) || price <= 0 || price > 10_000_000) return { ok: false, error: 'market.err.price' };
  const r = listingReq.safeParse({
    category: d.category,
    itemKey: d.itemKey,
    ...(d.cropId ? { cropId: d.cropId } : {}),
    ...(d.plotId ? { plotId: d.plotId } : {}),
    quantity,
    unit: d.unit,
    priceRsPerUnit: price,
    ...listingDates(today),
    delivery: d.delivery,
    radiusKm: 10,
    organic: d.organic,
  });
  return r.success ? { ok: true, req: r.data } : { ok: false, error: 'market.err.item' };
}

/** Catalogue grouped as the buyer sees it: produce first, then byproducts; nearest first inside. */
export function groupCatalogue(items: CatalogueItem[]): { category: CatalogueItem['category']; items: CatalogueItem[] }[] {
  return (['produce', 'byproduct'] as const)
    .map((category) => ({ category, items: items.filter((i) => i.category === category).sort((a, b) => a.ring - b.ring || a.priceRsPerUnit - b.priceRsPerUnit) }))
    .filter((g) => g.items.length > 0);
}

/** The items on offer, once each, by name: the buyer's quick picks above the list. */
export function itemChoices(items: CatalogueItem[], nameOf: (itemKey: string) => string): { itemKey: string; name: string }[] {
  const keys = [...new Set(items.map((i) => i.itemKey))];
  return keys.map((itemKey) => ({ itemKey, name: nameOf(itemKey) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Listings for one picked item and/or a typed word (matches the shown name or the item key). */
export function filterCatalogue(items: CatalogueItem[], f: { itemKey: string | null; text: string }, nameOf: (itemKey: string) => string): CatalogueItem[] {
  const q = f.text.trim().toLowerCase();
  return items.filter((i) => (!f.itemKey || i.itemKey === f.itemKey) && (!q || nameOf(i.itemKey).toLowerCase().includes(q) || i.itemKey.toLowerCase().includes(q)));
}

/** About how far a ring is (H3 res 7 cells are ~2.6 km apart), for "about 5 km". */
export const ringKm = (ring: number) => Math.max(1, Math.round(ring * 2.6));

/** Who I am on this order. `offered`: rung and may accept; `other`: someone else took it. */
export function myRole(o: { buyerUid: string; status: string; sellerFarmerId?: string; offeredTo: string[] }, me: { uid: string; farmerId: string | null }): 'buyer' | 'seller' | 'offered' | 'other' {
  if (o.buyerUid === me.uid) return 'buyer';
  if (me.farmerId && o.sellerFarmerId === me.farmerId) return 'seller';
  if (me.farmerId && o.status === 'placed' && o.offeredTo.includes(me.farmerId)) return 'offered';
  return 'other';
}

/** Contact (names, phones) only exists once a seller has accepted. */
export const contactOpen = (status: string) => ['accepted', 'ready', 'handed_over', 'paid', 'rated'].includes(status);

/** Item name: a byproduct from i18n, else the crop name from content, else the raw key. */
export function itemName(itemKey: string, t: (k: string) => string, cropName: (id: string) => string | null): string {
  if ((BYPRODUCTS as readonly string[]).includes(itemKey)) return t(`market.items.${itemKey}`);
  return cropName(itemKey) ?? itemKey;
}
