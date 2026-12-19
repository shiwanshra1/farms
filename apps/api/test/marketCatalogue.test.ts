import { describe, expect, it } from 'vitest';
import { gridDisk } from 'h3-js';
import { catalogueKm } from '@anvaddya/shared';
import { catalogue, CATALOGUE_RINGS } from '../src/market/mirror';

const home = '87283472bffffff';
const row = (id: string, cell: string, price: number) => ({ id, category: 'produce', item_key: 'onion', crop_id: 'onion', quantity: 20, unit: 'kg', price_rs: price, available_from: '2026-12-20', available_to: '2027-01-03', delivery: 'pickup', organic: 0, grade: null, village: 'Sonpur', cell });

/** A D1 stand-in: answers each batched query with the rows whose cell is among its bound cells. */
function fakeDb(rows: ReturnType<typeof row>[]) {
  const seen: number[] = [];
  const DB = {
    prepare: (_sql: string) => ({
      bind: (...args: unknown[]) => ({ args }),
    }),
    batch: async (stmts: { args: unknown[] }[]) =>
      stmts.map(({ args }) => {
        seen.push(args.length);
        const cells = new Set(args.slice(1, -1) as string[]);
        return { results: rows.filter((r) => cells.has(r.cell)) };
      }),
  };
  return { env: { DB } as never, seen };
}

describe('0.3.2 buyer catalogue distance', () => {
  it('maps 10 / 25 / 50 km to H3 rings and rejects anything else', () => {
    expect(CATALOGUE_RINGS).toEqual({ 10: 4, 25: 10, 50: 20 });
    expect(catalogueKm.parse(undefined)).toBe(10);
    expect(catalogueKm.parse('50')).toBe(50);
    expect(catalogueKm.safeParse('30').success).toBe(false);
  });

  it('10 km leaves out a listing 15 rings away; 50 km finds it, nearest then cheapest first', async () => {
    const far = gridDisk(home, 15).find((c) => !gridDisk(home, 14).includes(c))!;
    const near = gridDisk(home, 1)[1]!;
    const { env } = fakeDb([row('far', far, 18), row('nearDear', near, 30), row('nearCheap', near, 22), row('here', home, 25)]);
    expect((await catalogue(env, home, '2026-12-20')).map((i) => i.id)).toEqual(['here', 'nearCheap', 'nearDear']);
    const wide = await catalogue(env, home, '2026-12-20', 50);
    expect(wide.map((i) => i.id)).toEqual(['here', 'nearCheap', 'nearDear', 'far']);
    expect(wide[3]!.ring).toBe(15);
  });

  it('keeps every D1 query under 100 bound values', async () => {
    const { env, seen } = fakeDb([]);
    await catalogue(env, home, '2026-12-20', 50);
    expect(seen.length).toBe(Math.ceil(1261 / 90));
    expect(Math.max(...seen)).toBeLessThan(100);
  });
});
