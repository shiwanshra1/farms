import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  CURRENT_NOTICE_VERSION,
  agroRegion,
  careTemplate,
  cropStage,
  district,
  localized,
  monthDayWindow,
  playbook,
  riskCalendarEntry,
  scheme,
  season,
  soilType,
  stateId,
  tolerance,
} from '@anvaddya/shared';
import {
  WATER_SOURCES,
  agroRegions,
  careTemplates,
  crops,
  districts,
  districtSoil,
  mandiPlaceholders,
  playbooks,
  privacyNotice,
  riskCalendar,
  schemes,
  thresholds,
  variants,
} from '../src';

const waterSourceC2 = z.enum(WATER_SOURCES);

const cropC2 = z.object({
  id: z.string().min(1),
  name: localized,
  family: z.string().optional(),
  art: z.string().min(1),
  waterNeed: tolerance,
  supportedWaterSources: z.array(waterSourceC2).min(1),
  floodTolerance: tolerance,
  heatTolerance: tolerance,
  frostTolerance: tolerance,
  soils: z.array(soilType).min(1),
  _placeholderNote: z.string().includes('PLACEHOLDER'),
});

const variantC2 = z.object({
  id: z.string().min(1),
  cropId: z.string().min(1),
  agroRegionId: z.string().min(1),
  season,
  sowingWindow: monthDayWindow,
  varieties: z.array(z.string().min(1)).min(1),
  durationDays: z.number().int().positive(),
  costPerAcreRs: z.number().int().positive(),
  typicalYieldQtlPerAcre: z.number().positive(),
  stages: z.array(cropStage).min(2),
  careTemplateId: z.string().min(1),
  _placeholderNote: z.string().includes('PLACEHOLDER'),
});

const thresholdsC2 = z.object({
  _placeholderNote: z.string().includes('PLACEHOLDER'),
  heavyRainMm: z.number().positive(),
  extremeRainMm: z.number().positive(),
  highWindKmh: z.number().positive(),
  heatC: z.number(),
  coldC: z.number(),
  frostC: z.number(),
  dryDays: z.number().int().positive(),
});

describe('C2 content data', () => {
  it('validates agroRegions and the 3 launch districts (Ballia UP, Karnal HR, Nagpur MH)', () => {
    const parsedRegions = z.array(agroRegion).parse(agroRegions);
    const parsedDistricts = z.array(district).parse(districts);

    expect(parsedDistricts.map((d) => [d.id, d.stateId])).toEqual([
      ['up-ballia', 'UP'],
      ['hr-karnal', 'HR'],
      ['mh-nagpur', 'MH'],
    ]);

    const regionIds = new Set(parsedRegions.map((r) => r.id));
    for (const d of parsedDistricts) {
      expect(regionIds.has(d.agroRegionId)).toBe(true);
    }
  });

  it('has 20 starter crops using the C2 waterSource enum and valid soil types', () => {
    const parsed = z.array(cropC2).parse(crops);
    expect(parsed).toHaveLength(20);
    const ids = new Set(parsed.map((c) => c.id));
    expect(ids.size).toBe(20);
    for (const expected of [
      'wheat',
      'paddy',
      'maize',
      'mustard',
      'sugarcane',
      'cotton',
      'soybean',
      'chana',
      'arhar',
      'moong',
      'bajra',
      'jowar',
      'groundnut',
      'potato',
      'onion',
      'tomato',
      'ginger',
      'tea',
      'pineapple',
      'orange',
    ]) {
      expect(ids.has(expected)).toBe(true);
    }
  });

  it('has valid regional variants in integer rupees (costPerAcreRs) covering all 20 crops with contiguous stages', () => {
    const parsedVariants = z.array(variantC2).parse(variants);
    const cropIds = new Set(crops.map((c) => c.id));
    const regionIds = new Set(agroRegions.map((r) => r.id));
    const careIds = new Set(careTemplates.map((t) => t.id));

    const coveredCrops = new Set<string>();
    for (const v of parsedVariants) {
      expect(cropIds.has(v.cropId)).toBe(true);
      expect(regionIds.has(v.agroRegionId)).toBe(true);
      expect(careIds.has(v.careTemplateId)).toBe(true);
      coveredCrops.add(v.cropId);

      // Stages must start at 0, be contiguous, and end at durationDays.
      expect(v.stages[0]?.fromDay).toBe(0);
      expect(v.stages[v.stages.length - 1]?.toDay).toBe(v.durationDays);
      for (let i = 1; i < v.stages.length; i++) {
        expect(v.stages[i]!.fromDay).toBe(v.stages[i - 1]!.toDay + 1);
      }
    }
    expect(coveredCrops.size).toBe(20);
  });

  it('validates all care templates and ensures unique task ids per template', () => {
    const parsed = z.array(careTemplate).parse(careTemplates);
    expect(parsed.length).toBeGreaterThanOrEqual(20);
    for (const tpl of parsed) {
      expect(tpl.tasks.length).toBeGreaterThan(0);
      const taskIds = new Set(tpl.tasks.map((t) => t.id));
      expect(taskIds.size).toBe(tpl.tasks.length);
    }
  });

  it('covers all 7 core weather threat playbooks and thresholds', () => {
    const parsedPlaybooks = z.array(playbook).parse(playbooks);
    const threats = new Set(parsedPlaybooks.map((p) => p.threat));
    expect(parsedPlaybooks).toHaveLength(7);
    for (const t of [
      'heavy_rain',
      'flood',
      'dry_spell',
      'heatwave',
      'frost',
      'hail',
      'high_wind',
    ] as const) {
      expect(threats.has(t)).toBe(true);
    }
    thresholdsC2.parse(thresholds);
  });

  it('validates risk calendars for all 3 launch districts', () => {
    const parsed = z.array(riskCalendarEntry).parse(riskCalendar);
    const districtIds = new Set(parsed.map((r) => r.districtId));
    expect(districtIds.has('up-ballia')).toBe(true);
    expect(districtIds.has('hr-karnal')).toBe(true);
    expect(districtIds.has('mh-nagpur')).toBe(true);
  });

  it('validates central + UP/HR/MH schemes and district-to-soil guess table', () => {
    const parsedSchemes = z.array(scheme).parse(schemes);
    const ids = new Set(parsedSchemes.map((s) => s.id));
    for (const central of ['pm-kisan', 'pmfby', 'kcc', 'pmksy', 'pmmsy']) {
      expect(ids.has(central)).toBe(true);
    }
    const statesCovered = new Set(parsedSchemes.flatMap((s) => s.states));
    expect(statesCovered.has('UP')).toBe(true);
    expect(statesCovered.has('HR')).toBe(true);
    expect(statesCovered.has('MH')).toBe(true);

    const soilTableSchema = z.object({
      _placeholderNote: z.string().includes('PLACEHOLDER'),
      byDistrict: z
        .array(
          z.object({
            districtId: z.string(),
            stateId,
            defaultSoil: soilType,
            alternatives: z.array(soilType),
            note: localized,
          }),
        )
        .min(3),
      byStateFallback: z.record(stateId, soilType),
    });
    const parsedSoil = soilTableSchema.parse(districtSoil);
    expect(parsedSoil.byDistrict.map((d) => d.districtId)).toEqual([
      'up-ballia',
      'hr-karnal',
      'mh-nagpur',
    ]);
  });

  it('validates privacy notice v1 (hi/en) and mandi placeholder medians', () => {
    const noticeLang = z.object({
      title: z.string().min(1),
      summary: z.string().min(1),
      sections: z.array(z.object({ heading: z.string().min(1), body: z.string().min(1) })).min(5),
    });
    const parsedNotice = z
      .object({
        version: z.literal(CURRENT_NOTICE_VERSION),
        effectiveDate: z.string(),
        _placeholderNote: z.string().includes('PLACEHOLDER'),
        grievanceContact: z.object({
          name: z.string().includes('PLACEHOLDER'),
          email: z.email(),
          responseSlaDays: z.literal(7),
          statutoryDueDays: z.literal(90),
        }),
        hi: noticeLang,
        en: noticeLang,
      })
      .parse(privacyNotice);
    expect(parsedNotice.hi.sections.length).toBe(parsedNotice.en.sections.length);

    expect(mandiPlaceholders._placeholderNote).toContain('PLACEHOLDER');
    for (const c of crops) {
      const median =
        mandiPlaceholders.medianRsPerQtlByCrop[
          c.id as keyof typeof mandiPlaceholders.medianRsPerQtlByCrop
        ];
      expect(Number.isInteger(median) && median > 0).toBe(true);
    }
  });
});
