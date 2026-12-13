import { render, screen } from '@testing-library/react-native';
import { cropProjection as schema, type CropProjection } from '@anvaddya/shared';
import ProjectionScreen from '../projection/[planId]';
import { I18nProvider } from '@/i18n/context';
import { forgetProjection, loadProjection, ProjectionError } from '@/features/projection/api';
import { saveCosts } from '@/features/crops/api';
import { fireEvent } from '@testing-library/react-native';

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ planId: 'cp1', crop: 'Wheat' }) }));

/** A response exactly as the API returns it (D5 projection for 2 acres of wheat). */
const API: CropProjection = schema.parse({
  planId: 'cp1', cropId: 'wheat', variantId: 'wheat-up', areaAcres: 2,
  growth: { stages: [{ key: 'vegetative', from: '2026-11-15', to: '2027-03-15' }], harvestFrom: '2027-03-08', harvestTo: '2027-03-22', stageKey: 'vegetative', progressPct: 24 },
  investment: { totalRs: 28000, items: [{ item: 'seed', rs: 5000, source: 'farmer' }, { item: 'fertiliser', rs: 8000, source: 'state_avg' }, { item: 'labour', rs: 15000, source: 'content_default' }] },
  yieldQtl: { low: 28.8, mid: 36, high: 41.4 },
  priceAtHarvest: { low: 2100, mid: 2300, high: 2500 },
  mspRsPerQtl: 2425,
  incomeRs: { low: 60480, mid: 82800, high: 103500 },
  profitRs: { low: 32480, mid: 54800, high: 75500 },
  breakEvenRsPerQtl: 778,
  roiPct: 195.7,
  bestSell: { month: '2027-05', extraRsPerQtl: 360, extraPct: 15.7 },
  confidence: 'medium',
  placeholder: true,
  forecastMethod: 'seasonal-naive-trend@1',
});

jest.mock('@/features/projection/api', () => {
  const actual = jest.requireActual('@/features/projection/api');
  return { ...actual, loadProjection: jest.fn(), forgetProjection: jest.fn(async () => undefined) };
});
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/crops/api', () => ({ saveCosts: jest.fn(async () => undefined) }));
const wrap = (lang: 'en' | 'hi' = 'en') => render(<I18nProvider initial={lang}>{<ProjectionScreen />}</I18nProvider>);

it('H03 shows the API numbers as ranges, with the estimate chip, MSP, best time to sell and cost sources', async () => {
  (loadProjection as jest.Mock).mockResolvedValue(API);
  await wrap();
  expect(await screen.findByTestId('projection-estimate')).toHaveTextContent(/Estimate/);
  expect(screen.getByTestId('projection-confidence')).toHaveTextContent(/Medium confidence/);
  const numbers = {
    investment: screen.getByTestId('projection-investment'),
    output: screen.getByTestId('projection-output'),
    income: screen.getByTestId('projection-income'),
    profit: screen.getByTestId('projection-profit'),
    breakEven: screen.getByTestId('projection-break-even'),
    msp: screen.getByTestId('projection-msp'),
  };
  // The numbers block as rendered, pinned to this API response.
  expect(screen.getByTestId('projection-numbers')).toMatchSnapshot();
  expect(numbers.investment).toHaveTextContent(/₹28,000/);
  expect(numbers.output).toHaveTextContent(/28.8–41.4 quintal/);
  expect(numbers.income).toHaveTextContent(/₹60,480 – ₹1,03,500/);
  expect(numbers.profit).toHaveTextContent(/₹32,480 – ₹75,500/);
  expect(numbers.breakEven).toHaveTextContent(/₹778 per quintal/);
  expect(numbers.msp).toHaveTextContent(/₹2,425 per quintal/);
  expect(screen.getByTestId('projection-price')).toHaveTextContent(/Price at harvest \(March\)/);
  expect(screen.getByTestId('projection-price')).toHaveTextContent(/₹2,100 to ₹2,500/);
  expect(screen.getByTestId('projection-best-sell')).toHaveTextContent('Best time to sell: May (likely +16% over the harvest month)');
  expect(screen.getByTestId('projection-cost-seed')).toHaveTextContent(/Seed.*Your cost.*₹5,000/);
  expect(screen.getByTestId('projection-cost-fertiliser')).toHaveTextContent(/State average/);
  expect(screen.getByTestId('projection-note')).toHaveTextContent(/not a promise/);
});

it('H03 losses show a minus; no price → an empty state; in Hindi', async () => {
  (loadProjection as jest.Mock).mockResolvedValue({ ...API, profitRs: { low: -12500, mid: 2000, high: 9000 } });
  await wrap('hi');
  expect(await screen.findByTestId('projection-profit')).toHaveTextContent(/-₹12,500 – ₹9,000/);
  expect(screen.getByTestId('projection-note')).toHaveTextContent(/वादा नहीं/);
});

it('H03 says when there is no price data', async () => {
  (loadProjection as jest.Mock).mockRejectedValue(new ProjectionError('noPrice'));
  await wrap();
  expect(await screen.findByTestId('projection-no-price')).toBeTruthy();
});

it('U9 My actual costs: prefilled with my items, Save = one write, then the projection reloads with them', async () => {
  const mine = { ...API, investment: { totalRs: 31000, items: [{ item: 'seed' as const, rs: 8000, source: 'farmer' as const }, ...API.investment.items.slice(1)] } };
  (loadProjection as jest.Mock).mockResolvedValueOnce(API).mockResolvedValueOnce(mine);
  await wrap();
  await fireEvent.press(await screen.findByTestId('projection-edit-costs'));
  expect(screen.getByTestId('projection-my-cost-seed')).toHaveDisplayValue('5000');
  expect(screen.getByTestId('projection-my-cost-labour')).toHaveDisplayValue('');
  await fireEvent.changeText(screen.getByTestId('projection-my-cost-seed'), '8,000');
  await fireEvent.changeText(screen.getByTestId('projection-my-cost-machinery'), '3000');
  await fireEvent.press(screen.getByTestId('projection-save-costs'));
  expect(await screen.findByTestId('projection-costs-saved')).toBeTruthy();
  expect(saveCosts).toHaveBeenCalledTimes(1);
  expect(saveCosts).toHaveBeenCalledWith('f1', 'cp1', { seed: 8000, machinery: 3000 });
  expect(forgetProjection).toHaveBeenCalledWith('cp1');
  expect(await screen.findByTestId('projection-investment')).toHaveTextContent(/₹31,000/);
});
