import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  agroRegion,
  careTemplate,
  comboPattern,
  compatibilityPair,
  contentBundle,
  crop,
  cropRegionVariant,
  district,
  localUnit,
  livestockUnit,
  localized,
  playbook,
  riskCalendarEntry,
  rotationRule,
  scheme,
  soilType,
  stateId,
  waterSource,
} from '@anvaddya/shared';
import {
  NOTICE_VERSION,
  agroRegions,
  careTemplates,
  combos,
  compatibility,
  crops,
  districts,
  districtSoil,
  livestock,
  mandiPlaceholders,
  payTo,
  pilotRegions,
  playbooks,
  privacyNotice,
  riskCalendar,
  rotations,
  schemes,
  stateDefaultRegion,
  thresholds,
  variants,
} from '../src';

const cropWithMeta = crop.extend({
  supportedWaterSources: z.array(waterSource).min(1),
  _placeholderNote: z.string().includes('PLACEHOLDER'),
});

const variantWithMeta = cropRegionVariant.extend({
  _placeholderNote: z.string().includes('PLACEHOLDER'),
});

const districtWithMeta = district.extend({
  localLandUnit: localUnit,
  lgdCode: z.string().regex(/^\d{1,6}$/), // official LGD district code (C10)
});

const thresholdsSchema = z.object({
  _placeholderNote: z.string().includes('PLACEHOLDER'),
  heavyRainMm: z.number().positive(),
  veryHeavyRainMm: z.number().positive(),
  highWindKmh: z.number().positive(),
  heatC: z.number(),
  coldC: z.number(),
  frostC: z.number(),
  dryDays: z.number().int().positive(),
});

describe('C2 content data (aligned with S1 @anvaddya/shared)', () => {
  it('validates the full ContentBundle schema from @anvaddya/shared', () => {
    const bundle = contentBundle.parse({
      version: '2026-12-12.1',
      publishedAt: '2026-12-12T00:00:00Z',
      crops,
      variants,
      careTemplates,
      playbooks,
      riskCalendar,
      schemes,
      agroRegions,
      districts,
    });
    expect(bundle.crops).toHaveLength(30);
    expect(bundle.districts).toHaveLength(29);
  });

  it('validates agroRegions and the launch districts (Ballia, Karnal, Nagpur + C12a MP and Rajasthan)', () => {
    const parsedRegions = z.array(agroRegion).parse(agroRegions);
    const parsedDistricts = z.array(districtWithMeta).parse(districts);

    expect(parsedDistricts.slice(0, 9).map((d) => [d.id, d.stateId])).toEqual([
      ['up-ballia', 'UP'],
      ['hr-karnal', 'HR'],
      ['mh-nagpur', 'MH'],
      // C12a: wave 1 pilot districts of MP and Rajasthan (PLACEHOLDER).
      ['mp-indore', 'MP'],
      ['mp-dewas', 'MP'],
      ['mp-ujjain', 'MP'],
      ['mp-narmadapuram', 'MP'],
      ['rj-kota', 'RJ'],
      ['rj-ganganagar', 'RJ'],
    ]);

    const regionIds = new Set(parsedRegions.map((r) => r.id));
    for (const d of parsedDistricts) {
      expect(regionIds.has(d.agroRegionId)).toBe(true);
    }
  });

  it('has 30 crops (23 starter + 7 Wave 4) using S1 waterSource enum and valid soil types', () => {
    const parsed = z.array(cropWithMeta).parse(crops);
    expect(parsed).toHaveLength(30);
    const ids = new Set(parsed.map((c) => c.id));
    expect(ids.size).toBe(30);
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

  it('has valid regional variants in integer rupees (costPerAcreRs) covering all 30 crops with contiguous stages', () => {
    const parsedVariants = z.array(variantWithMeta).parse(variants);
    const cropIds = new Set(crops.map((c) => c.id));
    const regionIds = new Set(agroRegions.map((r) => r.id));
    const careIds = new Set(careTemplates.map((t) => t.id));

    const coveredCrops = new Set<string>();
    for (const v of parsedVariants) {
      expect(cropIds.has(v.cropId)).toBe(true);
      expect(regionIds.has(v.agroRegionId)).toBe(true);
      expect(careIds.has(v.careTemplateId)).toBe(true);
      expect(v.costPerAcreRs).toBeGreaterThan(0);
      coveredCrops.add(v.cropId);

      expect(v.stages[0]?.fromDay).toBe(0);
      expect(v.stages[v.stages.length - 1]?.toDay).toBe(v.durationDays);
      for (let i = 1; i < v.stages.length; i++) {
        expect(v.stages[i]!.fromDay).toBe(v.stages[i - 1]!.toDay + 1);
      }
    }
    expect(coveredCrops.size).toBe(30);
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
    thresholdsSchema.parse(thresholds);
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
        version: z.literal('2026-12-v1'),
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
    expect(NOTICE_VERSION).toBe('2026-12-v1');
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

  it('C12a: every live pilot district reaches a region with crops; new entries are marked PLACEHOLDER', () => {
    const byState = (stateDefaultRegion as { byState: Record<string, string> }).byState;
    const regionIds = new Set(agroRegions.map((r) => r.id));
    const districtIds = new Map(districts.map((d) => [d.id, d.agroRegionId]));
    const withCrops = new Set(variants.map((v) => v.agroRegionId));
    for (const p of pilotRegions.filter((r) => r.wave === 1)) {
      const region = (p.districtId && districtIds.get(p.districtId)) || byState[p.stateId];
      expect([p.name, region && regionIds.has(region) && withCrops.has(region)]).toEqual([
        p.name,
        true,
      ]);
    }
    for (const id of Object.values(byState)) expect(regionIds.has(id)).toBe(true);
    for (const d of districts.filter((x) => x.stateId === 'MP' || x.stateId === 'RJ')) {
      expect((d as { _placeholderNote?: string })._placeholderNote).toMatch(/PLACEHOLDER/);
    }
    for (const r of ['malwa-mp', 'south-east-plain-rj', 'north-west-irrigated-rj']) {
      const vs = variants.filter((v) => v.agroRegionId === r);
      expect(vs.length).toBeGreaterThanOrEqual(5);
      for (const v of vs)
        expect(v._placeholderNote).toMatch(/PLACEHOLDER — founder to verify for .*copied from/);
    }
  });
  it('C12b: wave 2 fruit crops and western Maharashtra content exist, all PLACEHOLDER, and stay off until verified', () => {
    const cropIds = new Set(crops.map((c) => c.id));
    const templates = new Set(careTemplates.map((t) => t.id));
    for (const id of ['onion', 'grapes', 'banana', 'pomegranate']) {
      expect(cropIds.has(id)).toBe(true);
      const vs = variants.filter(
        (v) => v.cropId === id && ['western-mh', 'khandesh-mh'].includes(v.agroRegionId),
      );
      expect([id, vs.length > 0]).toEqual([id, true]);
      for (const v of vs) {
        expect(v._placeholderNote).toMatch(/PLACEHOLDER/);
        expect(templates.has(v.careTemplateId)).toBe(true);
        expect(v.stages.at(-1)!.toDay).toBe(v.durationDays);
      }
    }
    for (const id of ['grapes', 'banana', 'pomegranate']) {
      expect(
        (crops.find((c) => c.id === id) as { _placeholderNote?: string })._placeholderNote,
      ).toMatch(/PLACEHOLDER/);
      expect(careTemplates.find((t) => t.id === `care-${id}-v1`)!._placeholderNote).toMatch(
        /PLACEHOLDER/,
      );
    }
    // Switched on for farmer testing (founder, 19 Dec): pilot districts point at the wave 2 regions.
    for (const r of ['western-mh', 'khandesh-mh']) {
      expect(districts.some((d) => d.agroRegionId === r)).toBe(true);
    }
  });

  it('C12c: combo content validates, every record is PLACEHOLDER, and every crop it names exists', () => {
    const marked = <T extends z.ZodType>(schema: T) =>
      z.intersection(schema, z.object({ _placeholderNote: z.string().includes('PLACEHOLDER') }));
    const cropIds = new Set(crops.map((c) => c.id));
    const families = new Set(crops.map((c) => c.family));
    for (const p of compatibility) {
      marked(compatibilityPair).parse(p);
      expect(cropIds.has(p.a) && cropIds.has(p.b)).toBe(true);
    }
    for (const c of combos) {
      marked(comboPattern).parse(c);
      for (const x of c.crops) expect(cropIds.has(x.cropId)).toBe(true);
    }
    for (const l of livestock) {
      marked(livestockUnit).parse(l);
      for (const id of l.feedFromResidue) expect(cropIds.has(id)).toBe(true);
    }
    for (const r of rotations) {
      marked(rotationRule).parse(r);
      for (const x of [r.after, ...r.next])
        expect(
          'cropId' in x ? cropIds.has(x.cropId!) : families.has((x as { family: string }).family),
        ).toBe(true);
    }
    expect(new Set(livestock.map((l) => l.kind)).size).toBe(5); // dairy, poultry, fish pond, goat, bees
    expect(compatibility.some((p) => p.relation === 'avoid')).toBe(true);
    // M4: every crop has row × plant spacing for plant counts on the layout.
    for (const c of crops) expect(crop.parse(c).spacingM).toBeDefined();
    // Quick crops: flagged exactly when every variant takes ≤ 90 days.
    const longest = (id: string) =>
      Math.max(...variants.filter((v) => v.cropId === id).map((v) => v.durationDays));
    for (const c of crops)
      expect((c as { shortCycle?: boolean }).shortCycle === true).toBe(longest(c.id) <= 90);
  });
  it('C12d: Wave 4 crops and South Indian regions exist, all PLACEHOLDER, and stay off until verified', () => {
    const W4_CROPS = ['chilli', 'coconut', 'rubber', 'turmeric', 'black_pepper', 'cardamom', 'arecanut'];
    const W4_REGIONS = ['krishna-godavari-ap', 'north-karnataka', 'kerala-midland'];
    const templates = new Set(careTemplates.map((t) => t.id));
    const medians = (mandiPlaceholders as { medianRsPerQtlByCrop: Record<string, number> }).medianRsPerQtlByCrop;
    for (const id of W4_CROPS) {
      const c = crops.find((x) => x.id === id) as { _placeholderNote?: string } | undefined;
      expect([id, c?._placeholderNote]).toEqual([id, expect.stringMatching(/PLACEHOLDER/)]);
      const vs = variants.filter((v) => v.cropId === id);
      expect([id, vs.length > 0]).toEqual([id, true]);
      for (const v of vs) {
        expect(v._placeholderNote).toMatch(/PLACEHOLDER/);
        expect(templates.has(v.careTemplateId)).toBe(true);
      }
      expect(medians[id]).toBeGreaterThan(0);
    }
    for (const t of careTemplates.filter((x) => W4_CROPS.some((c) => x.id === `care-${c.replace('_', '')}-v1`))) {
      expect(t._placeholderNote).toMatch(/PLACEHOLDER/);
    }
    // Switched on for farmer testing (founder, 19 Dec): pilot districts and state defaults use them.
    const byState = (stateDefaultRegion as { byState: Record<string, string> }).byState;
    for (const r of W4_REGIONS) {
      expect(agroRegions.some((x) => x.id === r)).toBe(true);
      expect(variants.filter((v) => v.agroRegionId === r).length).toBeGreaterThanOrEqual(3);
      expect(districts.some((d) => d.agroRegionId === r)).toBe(true);
      expect(Object.values(byState)).toContain(r);
    }
  });
  it('Farmer testing (19 Dec): every pilot district is live, listed, and reaches a region with crops; UPI ID set', () => {
    const regionIds = new Set(agroRegions.map((r) => r.id));
    const withCrops = new Set(variants.map((v) => v.agroRegionId));
    const byState = (stateDefaultRegion as { byState: Record<string, string> }).byState;
    const byLgd = new Map(districts.map((d) => [(d as { lgdCode?: string }).lgdCode, d]));
    for (const p of pilotRegions) {
      expect([p.name, p.status]).toEqual([p.name, 'live']);
      if (p.wave === 1) continue;
      const d = byLgd.get(p.districtLgd);
      expect([p.name, Boolean(d)]).toEqual([p.name, true]);
      const region = d?.agroRegionId ?? byState[p.stateId];
      expect([p.name, Boolean(region && regionIds.has(region) && withCrops.has(region))]).toEqual([p.name, true]);
      // Nagpur was a launch district before; the rest are new and PLACEHOLDER.
      if (d?.id !== 'mh-nagpur') expect((d as { _placeholderNote?: string })._placeholderNote).toMatch(/PLACEHOLDER/);
    }
    for (const v of variants.filter((x) => x.agroRegionId === 'gujarat-gj')) {
      expect(v._placeholderNote).toMatch(/PLACEHOLDER — founder to verify for Gujarat/);
    }
    expect((payTo as { upiId: string }).upiId).toMatch(/^[\w.-]+@[a-z]+$/);
  });
});
