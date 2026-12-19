import { describe, expect, it } from 'vitest';
import * as data from '@anvaddya/content';
import { contentBundle } from '@anvaddya/shared';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import {
  buildBundle,
  CONTENT_BUNDLE_KEY,
  CONTENT_VERSION_KEY,
  ContentError,
  comboProblems,
  unmarkedRecords,
  type ContentFiles,
} from '../src/content/bundle';

const files = (): ContentFiles =>
  structuredClone({
    crops: data.crops,
    variants: data.variants,
    careTemplates: data.careTemplates,
    playbooks: data.playbooks,
    riskCalendar: data.riskCalendar,
    schemes: data.schemes,
    agroRegions: data.agroRegions,
    districts: data.districts,
    thresholds: data.thresholds,
    districtSoil: data.districtSoil,
    mandiPlaceholders: data.mandiPlaceholders,
    commodities: data.commodities,
    msp: data.msp,
    costs: data.costs,
    stateDefaultRegion: data.stateDefaultRegion,
    thresholds11: data.thresholds11,
    compatibility: data.compatibility,
    combos: data.combos,
    livestock: data.livestock,
    rotations: data.rotations,
    organic: data.organic,
    setup: data.setup,
    exports: data.exportsData,
    payTo: data.payTo,
  }) as ContentFiles;
const now = new Date('2026-12-12T10:00:00Z');

describe('content bundle (B3)', () => {
  it('M7: phone models ride in the bundle; over 2 MB or serverOnly is refused', async () => {
    const tiny = {
      kind: 'trees',
      model: 'yield',
      modelVersion: 'yield-phone@1',
      serverOnly: false,
      features: ['x'],
      outputs: { p50: [[{ v: 1 }]] },
    };
    const { bundle, json } = await buildBundle({ ...files(), models: [tiny] }, now);
    expect(bundle.models).toEqual([tiny]);
    expect(contentBundle.parse(JSON.parse(json)).models).toHaveLength(1);
    const big = {
      ...tiny,
      outputs: { p50: [Array.from({ length: 120_000 }, () => ({ v: 1.2345678901 }))] },
    };
    await expect(buildBundle({ ...files(), models: [big] }, now)).rejects.toThrow(/over 2 MB/);
    await expect(
      buildBundle({ ...files(), models: [{ ...tiny, serverOnly: true }] }, now),
    ).rejects.toThrow(/serverOnly/);
    expect((await buildBundle(files(), now)).bundle.models).toBeUndefined();
  });

  it('builds from packages/content and validates with Zod', async () => {
    const { bundle, json } = await buildBundle(files(), now);
    expect(bundle.crops).toHaveLength(23);
    expect(bundle.thresholds.heavyRainMm).toBeGreaterThan(0);
    // The app validates the shared part with the shared schema.
    expect(contentBundle.safeParse(JSON.parse(json)).success).toBe(true);
  });

  it('C10: 1.1 content is in the bundle (commodities, MSP, costs, state regions, thresholds)', async () => {
    const { bundle } = await buildBundle(files(), now);
    expect(
      bundle.commodities?.find((c) => c.agmarknet === 'Bengal Gram(Gram)(Whole)')?.cropId,
    ).toBe('chana');
    expect(new Set(bundle.commodities?.map((c) => c.id)).size).toBe(bundle.commodities?.length);
    expect(bundle.msp?.every((m) => m.rsPerQtl > 0 && /^\d{4}-\d{2}$/.test(m.year))).toBe(true);
    expect(bundle.costs).toEqual([]);
    expect(bundle.stateDefaultRegion?.UP).toBe('middle-gangetic-up');
    expect(bundle.thresholds11?.yieldBand.low).toBeLessThan(bundle.thresholds11!.yieldBand.high);
    // Every crop with Agmarknet names has a commodity row; every MSP row names a real crop.
    const cropIds = new Set(bundle.crops.map((c) => c.id));
    expect(bundle.msp?.every((m) => cropIds.has(m.cropId))).toBe(true);
    expect(bundle.commodities?.every((c) => !c.cropId || cropIds.has(c.cropId))).toBe(true);
  });

  it('C10: an MSP row or the 1.1 thresholds without a PLACEHOLDER mark are refused', () => {
    const f = files();
    delete (f.msp![0] as Record<string, unknown>)._placeholderNote;
    delete (f.thresholds11 as Record<string, unknown>)._placeholderNote;
    expect(unmarkedRecords(f)).toEqual(['msp[0]', 'thresholds11']);
  });

  it('C12c: combo content rides in the bundle; broken links and avoid pairs in a combo are refused', async () => {
    const { bundle } = await buildBundle(files(), now);
    expect(bundle.combos!.length).toBeGreaterThan(0);
    expect(bundle.livestock!.length).toBe(5);
    expect(bundle.crops.filter((c) => c.shortCycle).map((c) => c.id)).toEqual(['moong', 'bajra']);
    expect(comboProblems(bundle)).toEqual([]);

    const f = files();
    const P = { _placeholderNote: 'PLACEHOLDER x' };
    const reason = { en: 'x', hi: 'x' };
    f.compatibility = [
      ...(f.compatibility ?? []),
      { a: 'maize', b: 'arhar', relation: 'avoid', reason, ...P },
      { a: 'maize', b: 'dragonfruit', relation: 'neutral', reason, ...P },
    ];
    f.combos = [
      ...(f.combos ?? []),
      {
        id: 'bad',
        name: reason,
        kind: 'intercrop',
        crops: [
          { cropId: 'maize', role: 'main' },
          { cropId: 'arhar', role: 'intercrop' },
        ],
        layout: 'rows',
        seasons: ['kharif'],
        ...P,
      },
    ];
    f.rotations = [
      {
        id: 'r',
        after: { family: 'tuber' },
        next: [{ cropId: 'wheat' }],
        kind: 'prefer',
        bonus: 0.1,
        reason,
        ...P,
      },
    ];
    f.crops = (f.crops as { id: string }[]).map((c) =>
      c.id === 'wheat' ? { ...c, shortCycle: true } : c,
    );
    await expect(buildBundle(f, now)).rejects.toThrow(
      /unknown crop "dragonfruit"[\s\S]*combo bad: maize and arhar are marked avoid[\s\S]*unknown family "tuber"[\s\S]*crop wheat: marked shortCycle/,
    );
    // Unmarked combo content is refused like any agronomic record.
    expect(unmarkedRecords({ ...files(), livestock: [{ id: 'x' }] })).toEqual(['livestock[0] (x)']);
  });

  it('A26: organic content rides in the bundle; unmarked records and unknown recipes are refused', async () => {
    const { bundle } = await buildBundle(files(), now);
    expect(bundle.organic!.recipes.map((r) => r.id)).toContain('jeevamrut');
    expect(bundle.organic!.plan.length).toBeGreaterThan(0);
    const f = files();
    const org = structuredClone(f.organic) as { recipes: Record<string, unknown>[]; plan: Record<string, unknown>[] };
    delete org.recipes[0]!._placeholderNote;
    expect(unmarkedRecords({ ...f, organic: org })).toEqual([`organic.recipes[0] (${org.recipes[0]!.id as string})`]);
    const broken = structuredClone(f.organic) as { plan: Record<string, unknown>[] };
    broken.plan[0]!.recipeId = 'magic-potion';
    await expect(buildBundle({ ...f, organic: broken }, now)).rejects.toThrow(/unknown recipe "magic-potion"/);
  });

  it('every agronomic record in the data is marked PLACEHOLDER', () => {
    expect(unmarkedRecords(files())).toEqual([]);
  });

  it('refuses a record without the PLACEHOLDER mark or a verification', async () => {
    const f = files();
    delete (f.variants[3] as Record<string, unknown>)._placeholderNote;
    (f.thresholds as Record<string, unknown>)._placeholderNote = 'checked';
    await expect(buildBundle(f, now)).rejects.toThrow(ContentError);
    expect(unmarkedRecords(f)).toEqual([expect.stringMatching(/^variants\[3\]/), 'thresholds']);
    (f.variants[3] as Record<string, unknown>)._verifiedBy = 'founder 2026-12-20';
    (f.thresholds as Record<string, unknown>)._verifiedBy = 'founder 2026-12-20';
    expect(unmarkedRecords(f)).toEqual([]);
  });

  it('refuses invalid data with a readable message', async () => {
    const f = files();
    (f.crops[0] as Record<string, unknown>).soils = ['moon dust'];
    await expect(buildBundle(f, now)).rejects.toThrow(/soils/);
  });

  it('the version is a content hash: same data same version, any change a new one', async () => {
    const a = await buildBundle(files(), now);
    const b = await buildBundle(files(), new Date('2027-01-01T00:00:00Z'));
    expect(a.bundle.version).toBe(b.bundle.version);
    const f = files();
    (f.thresholds as Record<string, number>).dryDays = 11;
    expect((await buildBundle(f, now)).bundle.version).not.toBe(a.bundle.version);
  });
});

describe('GET /v1/content/bundle', () => {
  function env(store = new Map<string, string>()): Env {
    let reads = 0;
    const KV = {
      get: async (k: string) => {
        reads++;
        return store.get(k) ?? null;
      },
      reads: () => reads,
    };
    return { KV: KV as unknown as KVNamespace, DB: {} as D1Database, FIREBASE_PROJECT_ID: 'demo' };
  }
  const reads = (e: Env) => (e.KV as unknown as { reads(): number }).reads();

  async function published() {
    const { bundle, json } = await buildBundle(files(), now);
    return {
      version: bundle.version,
      store: new Map([
        [CONTENT_VERSION_KEY, bundle.version],
        [CONTENT_BUNDLE_KEY, json],
      ]),
    };
  }

  it('serves the bundle with its version as ETag, no sign-in needed', async () => {
    const { version, store } = await published();
    const res = await createApp().request('/v1/content/bundle', {}, env(store));
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"${version}"`);
    expect(res.headers.get('cache-control')).toContain('max-age');
    const body = (await res.json()) as { version: string; crops: unknown[] };
    expect(body.version).toBe(version);
    expect(body.crops).toHaveLength(23);
  });

  it('answers 304 with one KV read when the phone has this version', async () => {
    const { version, store } = await published();
    const e = env(store);
    const res = await createApp().request(
      '/v1/content/bundle',
      { headers: { 'if-none-match': `"${version}"` } },
      e,
    );
    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
    expect(reads(e)).toBe(1);
  });

  it('sends the new bundle when the phone has an older version', async () => {
    const { store } = await published();
    const res = await createApp().request(
      '/v1/content/bundle',
      { headers: { 'if-none-match': '"old"' } },
      env(store),
    );
    expect(res.status).toBe(200);
  });

  it('503 before anything is published', async () => {
    const res = await createApp().request('/v1/content/bundle', {}, env());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'content_unavailable' } });
  });
});
