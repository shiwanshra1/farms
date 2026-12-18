import { describe, expect, it } from 'vitest';
import { cellFromRow, mlInputs, outlookFromRow } from '../src/ml/features';
import type { Env } from '../src/env';

const row = {
  cell: '873c10471ffffff',
  district_lgd: '126',
  agro_region: 'middle-gangetic-up',
  soil_ph: 7.3,
  soil_soc_gkg: 6.2,
  soil_n_gkg: 0.8,
  soil_cec: 18,
  soil_texture: 'clay_loam',
  elev_m: 62,
  slope_deg: 0.4,
  climate_json: JSON.stringify({
    rain_mm: [12, 10, 8, 6, 20, 120, 290, 280, 190, 50, 6, 5],
    t_max: Array(12).fill(30),
    t_min: Array(12).fill(18),
  }),
  sources: 'soilgrids-2.0;power-clim',
  built_at: '2026-12-18',
};

/** A D1 stand-in: answers by table name, or throws like a missing table. */
function fakeEnv(tables: Record<string, unknown[]>): Env {
  const DB = {
    prepare: (sql: string) => {
      const table = /FROM (\w+)/.exec(sql)![1]!;
      const rows = () => {
        if (!(table in tables)) throw new Error(`D1_ERROR: no such table: ${table}`);
        return tables[table]!;
      };
      const stmt = {
        bind: () => stmt,
        first: async () => rows()[0] ?? null,
        all: async () => ({ results: rows() }),
      };
      return stmt;
    },
  };
  return { DB } as unknown as Env;
}

describe('B15 ML inputs from D1', () => {
  it('turns a cell_features row into CellFeatures (soil, monthly climate, data version)', () => {
    const c = cellFromRow(row)!;
    expect(c).toMatchObject({
      cell: row.cell,
      districtLgd: '126',
      agroRegionId: 'middle-gangetic-up',
      soil: { texture: 'clay_loam', ph: 7.3, organicCarbonPct: 0.62 },
      elevationM: 62,
    });
    expect(c.rainMmByMonth).toHaveLength(12);
    expect(c.dataVersion).toBe('soilgrids-2.0;power-clim@2026-12-18');
    expect(
      cellFromRow({ ...row, climate_json: '{bad', soil_texture: null, soil_ph: null }),
    ).toMatchObject({ soil: {} });
    expect(cellFromRow({ ...row, soil_texture: 'not-a-class' })).toBeUndefined();
  });

  it('outlook: recent rows only; ONI strength and IOD sign', () => {
    expect(
      outlookFromRow(
        { month: '2026-10', oni: -1.2, iod: 0.5, enso_phase: 'la_nina' },
        '2026-12-19',
      ),
    ).toEqual({
      enso: 'la_nina',
      oni: -1.2,
      ensoStrength: 'moderate',
      iod: 'positive',
      asOf: '2026-10-01',
    });
    expect(
      outlookFromRow(
        { month: '2026-08', oni: 0.1, iod: null, enso_phase: 'neutral' },
        '2026-12-19',
      ),
    ).toBeUndefined(); // 4 months old
    expect(
      outlookFromRow(
        { month: '2026-12', oni: 0.1, iod: -0.1, enso_phase: 'neutral' },
        '2026-12-19',
      ),
    ).toMatchObject({ iod: 'neutral', ensoStrength: 'weak' });
  });

  it('missing tables (before the production load) give no inputs instead of failing the plan', async () => {
    await expect(
      mlInputs(fakeEnv({}), { h3Cell: row.cell, districtLgd: '126', today: '2026-12-19' }),
    ).resolves.toEqual({ cell: undefined, districtYields: undefined, outlook: undefined });
  });

  it('reads all three tables when they are loaded', async () => {
    const env = fakeEnv({
      cell_features: [row],
      district_crop_stats: [{ cropId: 'paddy', season: 'kharif', year: 2014, yieldTHa: 2.4 }],
      outlook_history: [{ month: '2026-11', oni: -0.6, iod: 0.1, enso_phase: 'la_nina' }],
    });
    const ml = await mlInputs(env, { h3Cell: row.cell, districtLgd: '126', today: '2026-12-19' });
    expect(ml.cell?.cell).toBe(row.cell);
    expect(ml.districtYields).toEqual([
      { cropId: 'paddy', season: 'kharif', year: 2014, yieldTHa: 2.4 },
    ]);
    expect(ml.outlook?.enso).toBe('la_nina');
    expect((await mlInputs(env, { today: '2026-12-19' })).cell).toBeUndefined(); // no cell, no district: only the outlook
  });
});
