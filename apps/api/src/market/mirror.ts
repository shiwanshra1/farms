import { gridDisk, gridDistance } from 'h3-js';
import type { CatalogueItem, CatalogueKm, Listing } from '@anvaddya/shared';
import type { Env } from '../env';
import { recordD1Writes, rowsWritten } from '../lib/d1Budget';

/** The catalogue reaches this far from the buyer's cell (k = 4 ≈ 10 km of res-7 cells, §9.1). */
export const CATALOGUE_K = 4;
/** H3 rings for each distance a buyer can pick (res-7 cell centres are ~2.4 km apart). */
export const CATALOGUE_RINGS: Record<CatalogueKm, number> = { 10: CATALOGUE_K, 25: 10, 50: 20 };
/** D1 takes at most 100 bound values a query: cells go in chunks under that. */
const CELLS_PER_QUERY = 90;

type Row = {
  id: string;
  category: CatalogueItem['category'];
  item_key: string;
  crop_id: string | null;
  quantity: number;
  unit: CatalogueItem['unit'];
  price_rs: number;
  available_from: string;
  available_to: string;
  delivery: CatalogueItem['delivery'];
  organic: number;
  grade: string | null;
  village: string;
  cell: string;
};

/** Upserts one listing's non-personal fields into the D1 mirror (seller id, names and phones stay out). */
export async function mirrorListing(env: Pick<Env, 'DB'>, id: string, l: Listing): Promise<void> {
  const r = await env.DB.prepare(
    `INSERT INTO listings (id, category, item_key, crop_id, quantity, unit, price_rs, available_from, available_to, delivery, organic, grade, village, village_id, district_id, cell, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET quantity = excluded.quantity, price_rs = excluded.price_rs, available_to = excluded.available_to, status = excluded.status, updated_at = excluded.updated_at`,
  )
    .bind(id, l.category, l.itemKey, l.cropId ?? null, l.quantity, l.unit, l.priceRsPerUnit, l.availableFrom, l.availableTo, l.delivery, l.organic ? 1 : 0, l.grade ?? null, l.villageName, l.villageId ?? null, l.districtId, l.h3Cell, l.status, new Date().toISOString())
    .run();
  await recordD1Writes(env as Env, rowsWritten(r as never));
}

export async function unmirrorListings(env: Pick<Env, 'DB'>, ids: string[]): Promise<void> {
  for (const id of ids) await env.DB.prepare('DELETE FROM listings WHERE id = ?').bind(id).run();
}

const ring = (from: string, to: string, k: number): number => {
  try {
    return gridDistance(from, to);
  } catch {
    return k;
  }
};

/**
 * Buyer catalogue (§9.1): active listings available today or later within `km` of the buyer
 * (10 km = 61 cells, 25 km = 331, 50 km = 1,261; one D1 query per 90 cells, run as one batch on
 * the cell index). D1 only, 0 Firestore reads. Output is the public shape: village and ring, never
 * seller identity or place. Nearest first, then cheapest; at most `limit` items.
 */
export async function catalogue(env: Pick<Env, 'DB'>, cell: string, today: string, km: CatalogueKm = 10, limit = 200): Promise<CatalogueItem[]> {
  const k = CATALOGUE_RINGS[km];
  let cells: string[];
  try {
    cells = gridDisk(cell, k);
  } catch {
    return [];
  }
  const stmts = [];
  for (let i = 0; i < cells.length; i += CELLS_PER_QUERY) {
    const chunk = cells.slice(i, i + CELLS_PER_QUERY);
    stmts.push(
      env.DB.prepare(
        `SELECT id, category, item_key, crop_id, quantity, unit, price_rs, available_from, available_to, delivery, organic, grade, village, cell
         FROM listings WHERE status = 'active' AND available_to >= ? AND cell IN (${chunk.map(() => '?').join(',')}) ORDER BY available_from LIMIT ?`,
      ).bind(today, ...chunk, limit),
    );
  }
  const results = await env.DB.batch<Row>(stmts);
  return results
    .flatMap((res) => res.results ?? [])
    .map((r) => ({
      id: r.id,
      category: r.category,
      itemKey: r.item_key,
      ...(r.crop_id ? { cropId: r.crop_id } : {}),
      quantity: r.quantity,
      unit: r.unit,
      priceRsPerUnit: r.price_rs,
      availableFrom: r.available_from,
      availableTo: r.available_to,
      delivery: r.delivery,
      organic: r.organic === 1,
      ...(r.grade ? { grade: r.grade } : {}),
      village: r.village,
      ring: ring(cell, r.cell, k),
    }))
    .sort((a, b) => a.ring - b.ring || a.priceRsPerUnit - b.priceRsPerUnit)
    .slice(0, limit);
}

/** Listing ids for a cascade round: same village, or within ring k of the buyer, for these items. */
export async function listingIdsFor(env: Pick<Env, 'DB'>, where: { villageId: string } | { cell: string; k: number }, itemKeys: string[], today: string): Promise<string[]> {
  if (!itemKeys.length) return [];
  const items = itemKeys.map(() => '?').join(',');
  if ('villageId' in where) {
    const r = await env.DB.prepare(`SELECT id FROM listings WHERE status = 'active' AND available_to >= ? AND village_id = ? AND item_key IN (${items}) LIMIT 30`)
      .bind(today, where.villageId, ...itemKeys)
      .all<{ id: string }>();
    return (r.results ?? []).map((x) => x.id);
  }
  let cells: string[];
  try {
    cells = gridDisk(where.cell, where.k);
  } catch {
    cells = [where.cell];
  }
  const r = await env.DB.prepare(`SELECT id FROM listings WHERE status = 'active' AND available_to >= ? AND item_key IN (${items}) AND cell IN (${cells.map(() => '?').join(',')}) LIMIT 30`)
    .bind(today, ...itemKeys, ...cells)
    .all<{ id: string }>();
  return (r.results ?? []).map((x) => x.id);
}
