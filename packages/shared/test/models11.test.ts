import { describe, expect, it } from 'vitest';
import {
  contentBundle,
  cropHealth,
  cropPlan,
  cropProjection,
  editDistance,
  farmer,
  HOME_DOC_MAX_BYTES,
  healthBand,
  homeDoc,
  hourSummary,
  weatherCell,
  mandiForecastRes,
  newServiceRequest,
  normalisePlaceName,
  placeMatchRank,
  placesStateFile,
  plot,
  priceForecast,
  suggestion,
  suggestionId,
  UPI_ID_RE,
} from '../src';

const now = new Date('2027-01-01T00:00:00Z');
const meta = { createdAt: now, updatedAt: now, schemaVersion: 1 };

const baseFarmer = {
  farmerId: 'f1',
  name: 'Ram',
  language: 'hi',
  channels: ['app'],
  stateId: 'UP',
  districtId: '182',
  villageName: 'Rasra',
  hasSmartphone: true,
  isAdultConfirmed: true,
  createdBy: { uid: 'u1', role: 'farmer' },
  ...meta,
};

describe('S3 farmer 1.1 fields', () => {
  it('accepts the optional farm records', () => {
    const r = farmer.safeParse({ ...baseFarmer, subDistrictLgd: '781', kisanId: 'UP-1234-5678', kccHolder: true, pmKisan: false, upiId: 'ram.k@okaxis' });
    expect(r.success).toBe(true);
  });
  it.each(['ram', 'r@1', '@okaxis', 'ram@ok axis', 'ram@b', 'ram@bank1'])('rejects the UPI ID %s', (upi) => {
    expect(farmer.safeParse({ ...baseFarmer, upiId: upi }).success).toBe(false);
  });
  it.each(['ram@ybl', 'ram.kumar-1@okhdfcbank', '9876543210@paytm'])('accepts the UPI ID %s', (upi) => {
    expect(UPI_ID_RE.test(upi)).toBe(true);
  });
  it('rejects a bad Kisan ID or sub-district code', () => {
    expect(farmer.safeParse({ ...baseFarmer, kisanId: 'a b' }).success).toBe(false);
    expect(farmer.safeParse({ ...baseFarmer, subDistrictLgd: 'Rasra' }).success).toBe(false);
  });
});

describe('S3 plot and plan', () => {
  const p = {
    name: 'Bada khet',
    boundary: [
      { lat: 25.75, lng: 84.14 },
      { lat: 25.751, lng: 84.14 },
      { lat: 25.751, lng: 84.141 },
    ],
    centroid: { lat: 25.7505, lng: 84.1405 },
    h3Cell: '873da1',
    geohash: 'tuvz4p0',
    areaAcres: 2,
    localUnit: 'bigha',
    areaLocal: 3.2,
    stateId: 'UP',
    districtId: '182',
    agroRegionId: 'igp-east',
    soilType: 'loamy',
    soilSource: 'guess',
    waterSources: ['tubewell'],
    ...meta,
  };
  it('plot accepts a land record number up to 60 characters', () => {
    expect(plot.safeParse({ ...p, landRecordNo: 'खसरा 123/4' }).success).toBe(true);
    expect(plot.safeParse({ ...p, landRecordNo: 'x'.repeat(61) }).success).toBe(false);
  });
  const plan = { plotId: 'p1', cropId: 'wheat', variantId: 'wheat-igp', contentVersion: 'v1', sowDate: '2026-11-20', areaAcres: 2, status: 'active', ...meta };
  it('plan accepts the farmer costs per item and rejects unknown items or negatives', () => {
    expect(cropPlan.safeParse({ ...plan, costs: { seed: 3000, labour: 8000 } }).success).toBe(true);
    expect(cropPlan.safeParse({ ...plan, costs: { tractor: 3000 } }).success).toBe(false);
    expect(cropPlan.safeParse({ ...plan, costs: { seed: -1 } }).success).toBe(false);
  });
});

describe('S3 land requests', () => {
  const r = {
    farmerId: 'f1',
    type: 'land_sell',
    location: { lat: 25.75841, lng: 84.14872, accuracyM: 8 },
    flexible: true,
    callPhone: '+919876543210',
    status: 'sent',
    emailStatus: 'pending',
    emailAttempts: 0,
    ...meta,
  };
  it('accepts the four land types with details', () => {
    for (const type of ['land_sell', 'land_buy', 'land_lease_in', 'land_lease_out']) {
      const land = { areaAcres: 2.5, priceRs: 1_500_000, priceUnit: 'total', villageIds: ['123456'], waterSource: 'tubewell', roadAccess: true, docsReady: 'not_sure' };
      expect(newServiceRequest.safeParse({ ...r, type, land }).success).toBe(true);
    }
  });
  it('limits villages to 3 and checks the enums', () => {
    expect(newServiceRequest.safeParse({ ...r, land: { villageIds: ['1', '2', '3', '4'] } }).success).toBe(false);
    expect(newServiceRequest.safeParse({ ...r, land: { purpose: 'mall' } }).success).toBe(false);
    expect(newServiceRequest.safeParse({ ...r, land: { priceUnit: 'per_month' } }).success).toBe(false);
    expect(newServiceRequest.safeParse({ ...r, land: { areaAcres: -1 } }).success).toBe(false);
  });
});

describe('S3 home doc 1.1', () => {
  const days = Array.from({ length: 10 }, (_, i) => ({ date: `2027-01-${String(i + 1).padStart(2, '0')}`, tMaxC: 22, tMinC: 9, rainMm: 0, windKmh: 6, symbol: 'clearsky_day' }));
  const crop = (n: number) => ({
    planId: `plan-${n}-xxxxxxxxxxxxxx`,
    plotId: `plot-${n}-xxxxxxxxxxxxxx`,
    cropId: 'wheat',
    day: 42,
    totalDays: 120,
    stageKey: 'tillering',
    plotName: 'Bada khet near the canal',
    areaAcres: 2.5,
    variantId: 'wheat-igp-east',
    sowDate: '2026-11-20',
    nextTasks: [
      { kind: 'spray', dueOn: '2027-01-04' },
      { kind: 'fertiliser', dueOn: '2027-01-06' },
      { kind: 'irrigation', dueOn: '2027-01-09' },
    ],
    health: { score: 82, band: 'good', reasons: ['on_schedule'] },
    earnings: { lowRs: 38000, highRs: 46000, confidence: 'low' },
  });
  const sug = (n: number) => ({
    id: suggestionId('price_rising', `plan-${n}`, '2027-03'),
    kind: 'price_rising',
    priority: 70,
    planId: `plan-${n}`,
    titleKey: 'suggest.priceRising.title',
    bodyKey: 'suggest.priceRising.body',
    params: { crop: 'wheat', month: '2027-03', pct: 9, district: 'Ballia' },
    action: { route: '/mandi/wheat', label: 'suggest.action.seePrice' },
    expiresOn: '2027-01-08',
  });
  const doc = {
    farmerId: 'f1',
    weather: { cell: '873da1fffffffff', days, risk: false, now: { tempC: 18, windKph: 7, humidityPct: 62, rainChancePct: 10, sky: 'sunny' } },
    crops: Array.from({ length: 10 }, (_, i) => crop(i)),
    suggestions: Array.from({ length: 6 }, (_, i) => sug(i)),
    bundleVersion: 'v1',
    builtAt: now,
    ...meta,
  };
  it('validates with the 1.1 fields', () => {
    const r = homeDoc.safeParse(doc);
    expect(r.error?.issues).toBeUndefined();
  });
  it('a 1.0 doc (no new fields) still validates', () => {
    const { suggestions: _s, ...old } = doc;
    expect(homeDoc.safeParse({ ...old, weather: { cell: 'c', days, risk: true }, crops: [{ planId: 'a', plotId: 'b', cropId: 'wheat', day: 1, totalDays: 120, stageKey: 'sowing' }] }).success).toBe(true);
  });
  it('stays under 40 KB with 10 crops and 6 suggestions', () => {
    expect(JSON.stringify(doc).length).toBeLessThan(HOME_DOC_MAX_BYTES);
  });
  it('caps suggestions at 6 and next tasks at 3', () => {
    expect(homeDoc.safeParse({ ...doc, suggestions: Array.from({ length: 7 }, (_, i) => sug(i)) }).success).toBe(false);
    expect(homeDoc.safeParse({ ...doc, crops: [{ ...crop(0), nextTasks: [...crop(0).nextTasks, { kind: 'other', dueOn: '2027-01-10' }] }] }).success).toBe(false);
  });
});

describe('S3 suggestions', () => {
  it('needs a route starting with / and a priority 1–100', () => {
    const s = { id: 'task_due:p1:t1', kind: 'task_due', priority: 50, titleKey: 'a', bodyKey: 'b', params: {}, expiresOn: '2027-01-02' };
    expect(suggestion.safeParse(s).success).toBe(true);
    expect(suggestion.safeParse({ ...s, priority: 0 }).success).toBe(false);
    expect(suggestion.safeParse({ ...s, action: { route: 'mandi', label: 'x' } }).success).toBe(false);
    expect(suggestion.safeParse({ ...s, kind: 'buy_tractor' }).success).toBe(false);
  });
});

describe('S3 forecast and projection', () => {
  const fc = {
    method: 'seasonal-naive-trend@1',
    granularity: 'month',
    basis: 'district',
    commodity: 'wheat',
    districtLgd: '182',
    asOf: '2026-12-12',
    lastPrice: 2150,
    points: [
      { period: '2027-01', mid: 2200, p10: 2050, p90: 2350 },
      { period: '2027-03', mid: 2450, p10: 2300, p90: 2600 },
    ],
    bestPeriod: '2027-03',
    upChance: { '2027-03': 0.7 },
    yearsUsed: 5,
  };
  it('price forecast: monthly and daily periods, chance in 0..1', () => {
    expect(priceForecast.safeParse(fc).success).toBe(true);
    expect(priceForecast.safeParse({ ...fc, granularity: 'day', points: [{ period: '2026-12-14', mid: 2160, p10: 2100, p90: 2220 }] }).success).toBe(true);
    expect(priceForecast.safeParse({ ...fc, upChance: { '2027-03': 1.2 } }).success).toBe(false);
    expect(priceForecast.safeParse({ ...fc, points: [{ period: 'March', mid: 1, p10: 1, p90: 1 }] }).success).toBe(false);
    expect(mandiForecastRes.safeParse({ forecast: null, history: [], source: 'agmarknet' }).success).toBe(true);
  });
  it('crop projection and health', () => {
    const p = {
      planId: 'p1',
      cropId: 'wheat',
      variantId: 'wheat-igp',
      areaAcres: 2,
      growth: { stages: [{ key: 'sowing', from: '2026-11-20', to: '2026-12-05' }], harvestFrom: '2027-03-15', harvestTo: '2027-03-29', stageKey: 'tillering', progressPct: 35 },
      investment: { totalRs: 36000, items: [{ item: 'seed', rs: 4000, source: 'content_default' }] },
      yieldQtl: { low: 28, mid: 35, high: 40 },
      priceAtHarvest: { low: 2100, mid: 2300, high: 2500 },
      mspRsPerQtl: 2425,
      incomeRs: { low: 58800, mid: 80500, high: 100000 },
      profitRs: { low: 22800, mid: 44500, high: 64000 },
      breakEvenRsPerQtl: 1029,
      roiPct: 124,
      bestSell: { month: '2027-05', extraRsPerQtl: 150, extraPct: 6.5 },
      confidence: 'low',
      placeholder: true,
    };
    expect(cropProjection.safeParse(p).success).toBe(true);
    expect(cropProjection.safeParse({ ...p, investment: { ...p.investment, items: [{ item: 'tractor', rs: 1, source: 'farmer' }] } }).success).toBe(false);
    expect(cropHealth.safeParse({ score: 101, band: 'good', reasons: [] }).success).toBe(false);
    expect(cropHealth.safeParse({ score: 60, band: 'watch', reasons: ['tasks_late', 'risk_soon', 'needs_water', 'price_below_cost'] }).success).toBe(false);
    expect([healthBand(75), healthBand(74), healthBand(50), healthBand(49)]).toEqual(['good', 'watch', 'watch', 'act']);
  });
});

describe('S3 places', () => {
  it('normalises spellings', () => {
    expect(normalisePlaceName('BALLIA')).toBe('balia');
    expect(normalisePlaceName('Kanpur (Dehat)')).toBe('kanpur');
    expect(normalisePlaceName('Wazirpur')).toBe('vazirpur');
    expect(normalisePlaceName('Meerut')).toBe('mirut');
  });
  it('ranks exact, prefix, contains and near spellings', () => {
    expect(placeMatchRank('Ballia', 'Ballia')).toBe(0);
    expect(placeMatchRank('bal', 'Ballia')).toBe(1);
    expect(placeMatchRank('lia', 'Ballia')).toBe(2);
    expect(placeMatchRank('baliya', 'Ballia')).toBe(3);
    expect(placeMatchRank('बलिया', 'Ballia', 'बलिया')).toBe(0);
    expect(placeMatchRank('gorakhpur', 'Ballia')).toBeNull();
    expect(placeMatchRank('  ', 'Ballia')).toBeNull();
  });
  it('edit distance stops early', () => {
    expect(editDistance('ballia', 'balia')).toBe(1);
    expect(editDistance('abcdef', 'uvwxyz', 2)).toBe(3);
  });
  it('state file shape', () => {
    const f = {
      version: 'lgd-2026-12-08',
      state: { lgd: '9', name: { en: 'Uttar Pradesh', hi: 'उत्तर प्रदेश' }, code: 'UP' },
      districts: [{ lgd: '182', stateLgd: '9', name: { en: 'Ballia', hi: 'बलिया' }, agroRegionId: 'igp-east', hasMandi: true }],
      subDistricts: [['781', '182', 'Rasra', 'रसड़ा']],
      villages: { '182': [['190001', 'Rasra Khas', 'रसड़ा ख़ास', '781', '221712'], ['190002', 'Nagra', 'नगरा', '781', null]] },
    };
    expect(placesStateFile.safeParse(f).success).toBe(true);
    expect(placesStateFile.safeParse({ ...f, villages: { '182': [['x', 'a', 'b', '781', null]] } }).success).toBe(false);
  });
});

describe('S3 content 1.1 is optional', () => {
  it('a bundle with commodities, MSP and costs validates', () => {
    const b = {
      version: 'v1',
      publishedAt: '2026-12-13T00:00:00Z',
      crops: [],
      variants: [],
      careTemplates: [],
      playbooks: [],
      riskCalendar: [],
      schemes: [],
      agroRegions: [],
      districts: [],
      commodities: [{ agmarknet: 'Wheat', id: 'wheat', name: { hi: 'गेहूँ', en: 'Wheat' }, storable: true, maxStorageMonths: 4, forecast: true }],
      msp: [{ cropId: 'wheat', year: '2026-27', season: 'rabi', rsPerQtl: 2585 }],
      costs: [{ cropId: 'wheat', perAcreRs: { seed: 2500, labour: 6000 } }],
      stateDefaultRegion: { UP: 'igp-east' },
    };
    expect(contentBundle.safeParse(b).success).toBe(true);
    const { commodities: _c, msp: _m, costs: _k, stateDefaultRegion: _r, ...old } = b;
    expect(contentBundle.safeParse(old).success).toBe(true);
  });
});

describe('D1 weather cell hours', () => {
  const hour = { at: '2026-12-13T05:00:00Z', tempC: 18.2, windKph: 7.2, humidityPct: 64, rainMm: 0, symbol: 'fair' };
  it('accepts up to 24 hours and rejects bad values', () => {
    expect(hourSummary.safeParse(hour).success).toBe(true);
    expect(hourSummary.safeParse({ ...hour, humidityPct: 120 }).success).toBe(false);
    expect(hourSummary.safeParse({ ...hour, at: '2026-12-13' }).success).toBe(false);
    const cell = { fetchedAt: new Date(), expiresAt: new Date(), days: [], flags: [], createdAt: new Date(), updatedAt: new Date(), schemaVersion: 1 };
    expect(weatherCell.safeParse(cell).success).toBe(true);
    expect(weatherCell.safeParse({ ...cell, hours: Array(24).fill(hour) }).success).toBe(true);
    expect(weatherCell.safeParse({ ...cell, hours: Array(25).fill(hour) }).success).toBe(false);
  });
});
