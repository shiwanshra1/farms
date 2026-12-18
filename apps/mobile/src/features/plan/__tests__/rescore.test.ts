import * as data from '@anvaddya/content';
import {
  clearModelCache,
  contentBundle,
  engineSnapshotOf,
  recommend,
  type ContentBundle,
  type EngineInput,
} from '@anvaddya/shared';
import { parseRec } from '../plan';
import { engineContent, istDay, ownCosts, rescore } from '../rescore';

// The bundle as the phone caches it (real placeholder content), with one phone model.
const phoneModel = {
  kind: 'trees',
  model: 'yield',
  modelVersion: 'yield-phone@1',
  trainedAt: '2026-12-19T00:00:00.000Z',
  dataVersion: 't',
  metrics: {},
  features: ['content_yield_qtl_acre'],
  outputs: {
    p10: [[{ f: 0, t: 10, l: 1, r: 2 }, { v: 4.5 }, { v: 9.25 }]],
    p50: [[{ f: 0, t: 10, l: 1, r: 2 }, { v: 6.5 }, { v: 14.75 }]],
    p90: [[{ f: 0, t: 10, l: 1, r: 2 }, { v: 8 }, { v: 19 }]],
  },
};
const rawBundle = {
  version: 'cv1',
  publishedAt: '2026-12-19T00:00:00.000Z',
  crops: data.crops,
  variants: data.variants,
  careTemplates: data.careTemplates,
  playbooks: data.playbooks,
  riskCalendar: data.riskCalendar,
  schemes: data.schemes,
  agroRegions: data.agroRegions,
  districts: data.districts,
  mandis: data.mandiPlaceholders,
  models: [phoneModel],
};
const raw = JSON.stringify(rawBundle);
const bundle: ContentBundle = contentBundle.parse(JSON.parse(raw));
const ec = engineContent(bundle, raw);

// A plot in the region of the first kharif variant, sown inside its window.
const v = (
  data.variants as { agroRegionId: string; season: string; sowingWindow: { from: string } }[]
).find((x) => x.season === 'kharif')!;
const district = (data.districts as { id: string; agroRegionId: string }[]).find(
  (d) => d.agroRegionId === v.agroRegionId,
)!;
const workerInput = (models: EngineInput['models']): EngineInput => ({
  plot: {
    agroRegionId: v.agroRegionId,
    districtId: district.id,
    soilType: 'alluvial',
    waterSources: ['tubewell'],
    areaAcres: 2,
  },
  targetSowDate: `2027-${v.sowingWindow.from}`,
  history: [],
  content: ec.content,
  models,
});

/** What the Worker stores: the plan plus its inputs, read back from Firestore on the phone. */
function storedRec(input: EngineInput) {
  const out = recommend(input);
  const doc = JSON.parse(
    JSON.stringify({
      farmerId: 'f1',
      plotId: 'p1',
      targetSowDate: input.targetSowDate,
      status: 'approved',
      ranked: out.ranked,
      mix: out.mix,
      modelVersions: out.modelVersions,
      engineInputs: engineSnapshotOf(input, out),
      schemaVersion: 1,
    }),
  ) as Record<string, unknown>;
  return { out, rec: parseRec('r1', doc, Date.parse('2026-12-19T06:00:00Z'))! };
}

const fetchSpy = jest.fn(() => {
  throw new Error('offline');
});
beforeAll(() => {
  global.fetch = fetchSpy as unknown as typeof fetch;
});
beforeEach(() => clearModelCache());

describe('M7 re-scoring on the phone', () => {
  it('offline, the phone gets the Worker’s scores for the same plan (server-only model replayed)', () => {
    const serverOnly = { ...phoneModel, modelVersion: 'yield-server@1', serverOnly: true };
    const { out, rec } = storedRec(workerInput({ yield: serverOnly }));
    expect(out.ranked.length).toBeGreaterThan(1);
    expect(rec.modelVersions?.yield).toBe('yield-server@1');
    const phone = rescore(rec, ec)!;
    expect(phone.ranked).toEqual(out.ranked);
    expect(phone.mix).toEqual(out.mix);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses the bundle’s model when the plan names its version (no recorded outputs)', () => {
    const { out, rec } = storedRec(workerInput({ yield: phoneModel }));
    const noOutputs = { ...rec, engineInputs: { ...rec.engineInputs!, outputs: undefined } };
    expect(rescore(noOutputs, ec)!.ranked).toEqual(out.ranked);
    // Without the file, the baseline would answer: different numbers.
    expect(rescore(noOutputs, { ...ec, models: [] })!.ranked).not.toEqual(out.ranked);
  });

  it('own costs re-score at once; typed text is cleaned', () => {
    const { out, rec } = storedRec(workerInput({}));
    const top = out.ranked[0]!;
    const costs = ownCosts({ [top.variantId]: '₹ 99,000', other: 'abc', zero: '0' });
    expect(costs).toEqual({ [top.variantId]: 99000 });
    const mine = rescore(rec, ec, costs)!;
    const after = mine.ranked.find((r) => r.variantId === top.variantId)!;
    expect(after.investmentPerAcre).toBe(99000);
    expect(mine.profitPerAcre[top.variantId]!.p50).toBe(
      out.profitPerAcre[top.variantId]!.p50 - (99000 - top.investmentPerAcre),
    );
  });

  it('an older plan without stored inputs is shown as stored (null)', () => {
    const { rec } = storedRec(workerInput({}));
    expect(rescore({ ...rec, engineInputs: undefined }, ec)).toBeNull();
    expect(istDay(Date.parse('2026-12-18T20:00:00Z'))).toBe('2026-12-19');
  });
});
