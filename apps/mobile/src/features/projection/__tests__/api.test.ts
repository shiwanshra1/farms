import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadProjection, PROJECTION_TTL_MS, ProjectionError } from '../api';

jest.mock('@/lib/firebase', () => ({ auth: () => ({ currentUser: null }) }));

const projection = {
  planId: 'cp1', cropId: 'wheat', variantId: 'v', areaAcres: 1,
  growth: { stages: [], harvestFrom: '2027-03-08', harvestTo: '2027-03-22', stageKey: 's', progressPct: 10 },
  investment: { totalRs: 1000, items: [] }, yieldQtl: { low: 1, mid: 2, high: 3 },
  priceAtHarvest: { low: 1, mid: 2, high: 3 }, incomeRs: { low: 1, mid: 2, high: 3 }, profitRs: { low: 1, mid: 2, high: 3 },
  breakEvenRsPerQtl: 500, roiPct: 1, confidence: 'low', placeholder: true,
};

it('serves a fresh copy from the phone without calling the API; a stale one when the call fails', async () => {
  await AsyncStorage.setItem('projection:v1:cp1', JSON.stringify({ at: 1_000, projection }));
  const fetchSpy = jest.spyOn(global, 'fetch');
  await expect(loadProjection('cp1', 1_000 + PROJECTION_TTL_MS - 1)).resolves.toEqual(projection);
  expect(fetchSpy).not.toHaveBeenCalled();
  await expect(loadProjection('cp1', 1_000 + PROJECTION_TTL_MS + 1)).resolves.toEqual(projection);
});

it('without a cached copy a failure is a ProjectionError', async () => {
  await expect(loadProjection('nothing')).rejects.toBeInstanceOf(ProjectionError);
});
