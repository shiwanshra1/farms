import { describe, expect, it } from 'vitest';
import { FEATURES, SOIL_TYPES, buildFeatures, missingCount, soilType } from '../src';

const base = {
  crop: { waterNeed: 'high' as const },
  variant: { durationDays: 120, season: 'kharif' as const, typicalYieldQtlPerAcre: 18 },
  plot: { soilType: 'alluvial' as const, waterSources: ['canal' as const, 'rainfed' as const] },
  targetSowDate: '2027-06-20',
};

describe('M6 feature row', () => {
  it('has every feature, in order, numbers or null', () => {
    const row = buildFeatures(base);
    expect(Object.keys(row)).toEqual([...FEATURES]);
    expect(row).toMatchObject({
      irrigated: 1,
      water_capacity: 2,
      water_need: 2,
      season: 1,
      sow_month: 6,
      soil_type: 0,
      content_yield_qtl_acre: 18,
      district_years: 0,
    });
    expect(missingCount(row)).toBe(12); // no cell (7), history (2) or outlook (3)
  });

  it('cell, district history and outlook fill the rest', () => {
    const row = buildFeatures({
      ...base,
      cell: {
        cell: 'x',
        districtLgd: '1',
        soil: { texture: 'clay_loam', ph: 7.1 },
        rainMmByMonth: [0, 0, 0, 0, 0, 100, 300, 250, 150, 0, 0, 0],
        tMaxCByMonth: Array(12).fill(33),
        tMinCByMonth: Array(12).fill(24),
        elevationM: 60,
        slopeDeg: 1,
        dataVersion: 't',
      },
      districtHistory: [2010, 2011, 2012, 2013, 2014, 2009].map((year, i) => ({
        year,
        yieldTHa: 2 + i * 0.1,
      })),
      outlook: { enso: 'el_nino', oni: 1.2, iod: 'negative', asOf: '2026-12-01' },
    });
    expect(row.season_rain_mm).toBe(800); // June–October
    expect(row).toMatchObject({
      soil_texture: 7,
      soil_ph: 7.1,
      district_yield_last_t_ha: 2.4,
      district_yield_med5_t_ha: 2.2,
      district_years: 6,
      enso: 1,
      iod: -1,
      oni: 1.2,
    });
    expect(missingCount(row)).toBe(0);
  });

  it('soil codes follow the shared enum (append only)', () => {
    expect(SOIL_TYPES).toEqual(soilType.options.filter((s) => s !== 'unknown'));
    expect(
      buildFeatures({ ...base, plot: { ...base.plot, soilType: 'unknown' } }).soil_type,
    ).toBeNull();
  });
});
