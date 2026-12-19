import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import PartnerScreen from '../partner/index';
import PartnerApplyScreen from '../partner/apply';
import PartnerJobScreen from '../partner/job/[id]';
import { I18nProvider } from '@/i18n/context';
import { currentPartnerId } from '@/features/auth/api';
import { useBooking } from '@/features/bookings/api';
import { acceptJob, applyPartner, loadMyJobs, loadOffers, loadPartner, moveJob, PartnerApiError, rateFarmer, setAvailable } from '@/features/partner/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]),
  };
});
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 25.761234, longitude: 84.149876 } })),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-pa' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1'), currentPartnerId: jest.fn(async () => 'pa') }));
jest.mock('@/features/profile/api', () => ({ farmerPlace: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia', zoneId: 'z1', phone: '+919811111111' })) }));
jest.mock('@/features/plots/api', () => ({ loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North field', centroid: { lat: 25.76123, lng: 84.14988 }, areaAcres: 2.5 }]) }));
jest.mock('@/features/bookings/api', () => ({ useBooking: jest.fn() }));
jest.mock('@/features/partner/api', () => {
  class PartnerApiError extends Error {
    code: string;
    constructor(mockStatus: number, mockCode: string) {
      super(mockCode);
      this.code = mockCode;
    }
  }
  return {
    PartnerApiError,
    applyPartner: jest.fn(async () => ({ partnerId: 'u-pa', status: 'pending', cells: 91 })),
    loadOffers: jest.fn(async () => []),
    acceptJob: jest.fn(async () => undefined),
    moveJob: jest.fn(async () => undefined),
    loadPartner: jest.fn(),
    setAvailable: jest.fn(async () => undefined),
    loadMyJobs: jest.fn(async () => []),
    rateFarmer: jest.fn(async () => undefined),
  };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const me = (patch: Record<string, unknown> = {}) => ({ id: 'pa', uid: 'u-pa', name: 'Ravi Kumar', phone: '+919811111111', skills: ['labour'], machines: [], serviceCells: [], radiusKm: 10, status: 'active', available: true, jobsDone: 3, feesDueRs: 150, ...patch });
const offer = { id: 'job1', service: 'labour', workType: 'weeding', date: '2026-12-20', slot: 'morning', quantity: { workers: 3 }, estimate: { minRs: 1200, maxRs: 1500, feeRs: 75 }, distanceKm: 2, roundEndsAt: new Date(Date.now() + 7 * 60_000).toISOString() };

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
  (currentPartnerId as jest.Mock).mockResolvedValue('pa');
});

it('not a partner: Become a partner', async () => {
  (currentPartnerId as jest.Mock).mockResolvedValue(null);
  (loadPartner as jest.Mock).mockResolvedValue(null);
  await wrap(<PartnerScreen />);
  await fireEvent.press(await screen.findByTestId('partner-become'));
  expect(router.push).toHaveBeenCalledWith('/partner/apply');
});

it('applied: the pending note', async () => {
  (currentPartnerId as jest.Mock).mockResolvedValue(null);
  (loadPartner as jest.Mock).mockResolvedValue(me({ status: 'pending', available: false }));
  await wrap(<PartnerScreen />);
  expect(await screen.findByTestId('partner-pending')).toHaveTextContent(/call you to verify/);
  expect(loadPartner).toHaveBeenCalledWith('u-pa');
});

it('jobs: a ringing offer with distance, pay and time left; accept opens My job', async () => {
  (loadPartner as jest.Mock).mockResolvedValue(me());
  (loadOffers as jest.Mock).mockResolvedValue([offer]);
  await wrap(<PartnerScreen />);
  const card = await screen.findByTestId('partner-offer-job1');
  expect(card).toHaveTextContent(/Weeding · 20\/12 · Morning/);
  expect(card).toHaveTextContent(/3 workers/);
  expect(card).toHaveTextContent(/About 2 km away/);
  expect(card).toHaveTextContent(/Pay ₹1,200 – ₹1,500/);
  expect(card).toHaveTextContent(/Answer within [78] min/);
  await act(async () => fireEvent.press(screen.getByTestId('partner-accept-job1')));
  expect(acceptJob).toHaveBeenCalledWith('job1');
  expect(router.push).toHaveBeenCalledWith({ pathname: '/partner/job/[id]', params: { id: 'job1' } });
});

it('jobs: taken by someone else hides it; Not now hides it too', async () => {
  (loadPartner as jest.Mock).mockResolvedValue(me());
  (loadOffers as jest.Mock).mockResolvedValue([offer, { ...offer, id: 'job2' }]);
  (acceptJob as jest.Mock).mockRejectedValueOnce(new PartnerApiError(409, 'taken'));
  await wrap(<PartnerScreen />);
  await act(async () => fireEvent.press(await screen.findByTestId('partner-accept-job1')));
  expect(screen.getByTestId('partner-msg')).toHaveTextContent('Someone else took this job.');
  expect(screen.queryByTestId('partner-offer-job1')).toBeNull();
  await fireEvent.press(screen.getByTestId('partner-decline-job2'));
  expect(screen.getByTestId('partner-no-offers')).toBeTruthy();
});

it('availability switch writes partners/{id}.available', async () => {
  (loadPartner as jest.Mock).mockResolvedValue(me({ available: true }));
  await wrap(<PartnerScreen />);
  await act(async () => fireEvent.press(await screen.findByTestId('partner-available')));
  expect(setAvailable).toHaveBeenCalledWith('pa', false);
  expect(screen.getByText('You will not get new jobs.')).toBeTruthy();
});

it('my jobs and earnings: the sum of done jobs (gross, fee, net) and fees due', async () => {
  (loadPartner as jest.Mock).mockResolvedValue(me());
  (loadMyJobs as jest.Mock).mockResolvedValue([
    { id: 'a', service: 'labour', workType: 'weeding', date: '2026-12-18', slot: 'morning', status: 'paid', priceRs: 1400, feeRs: 70 },
    { id: 'b', service: 'labour', workType: 'sowing', date: '2026-12-17', slot: 'full_day', status: 'rated', priceRs: 2200, feeRs: 50 },
    { id: 'c', service: 'labour', workType: 'harvesting', date: '2026-12-16', slot: 'morning', status: 'done', priceRs: 600, feeRs: 30 },
    { id: 'd', service: 'labour', workType: 'loading', date: '2026-12-21', slot: 'morning', status: 'assigned' },
  ]);
  await wrap(<PartnerScreen />);
  await fireEvent.press(await screen.findByTestId('partner-tab-mine'));
  expect(screen.getByTestId('partner-job-d')).toHaveTextContent(/Partner coming/);
  await fireEvent.press(screen.getByTestId('partner-tab-earnings'));
  expect(screen.getByTestId('partner-earn-jobs')).toHaveTextContent(/Jobs done\s*3/);
  expect(screen.getByTestId('partner-earn-gross')).toHaveTextContent(/₹4,200/);
  expect(screen.getByTestId('partner-earn-fee')).toHaveTextContent(/₹150/);
  expect(screen.getByTestId('partner-earn-net')).toHaveTextContent(/₹4,050/);
  expect(screen.getByTestId('partner-fees-due')).toHaveTextContent(/₹150/);
});

const job = (patch: Record<string, unknown>) =>
  (useBooking as jest.Mock).mockReturnValue({
    loading: false,
    missing: false,
    booking: { id: 'job1', farmerId: 'f1', service: 'labour', workType: 'weeding', date: '2026-12-20', slot: 'morning', status: 'assigned', partnerId: 'pa', location: { lat: 25.76, lng: 84.15 }, callPhone: '+919800000001', quantity: { workers: 3 }, broadcastRound: 0, offeredTo: ['pa'], ...patch },
  });

it('my job: one forward button at a time', async () => {
  mockParams = { id: 'job1' };
  job({});
  await wrap(<PartnerJobScreen />);
  expect(screen.getByTestId('partner-job-next')).toHaveTextContent(/I am on the way/);
  await act(async () => fireEvent.press(screen.getByTestId('partner-job-next')));
  expect(moveJob).toHaveBeenCalledWith('job1', 'on_the_way', undefined);
});

it('my job: done needs the price', async () => {
  mockParams = { id: 'job1' };
  job({ status: 'started' });
  await wrap(<PartnerJobScreen />);
  expect(screen.getByTestId('partner-job-next')).toHaveTextContent(/Work done/);
  await act(async () => fireEvent.press(screen.getByTestId('partner-job-next')));
  expect(screen.getByTestId('partner-job-error')).toHaveTextContent(/Enter the price first/);
  await fireEvent.changeText(screen.getByTestId('partner-job-price-input'), '1400');
  await act(async () => fireEvent.press(screen.getByTestId('partner-job-next')));
  expect(moveJob).toHaveBeenLastCalledWith('job1', 'done', 1400);
});

it('my job: after paid no button (the farmer rates); the partner rates the farmer once', async () => {
  mockParams = { id: 'job1' };
  job({ status: 'paid', priceRs: 1400 });
  await wrap(<PartnerJobScreen />);
  expect(screen.queryByTestId('partner-job-next')).toBeNull();
  expect(screen.getByTestId('partner-job-price')).toHaveTextContent(/Price ₹1,400/);
  await fireEvent.press(screen.getByTestId('partner-job-star-5'));
  await act(async () => fireEvent.press(screen.getByTestId('partner-job-rate-send')));
  expect(rateFarmer).toHaveBeenCalledWith('job1', 5);
  expect(screen.getByTestId('partner-job-rated')).toBeTruthy();
});

it('apply: says what is missing, then sends the application with the field as centre', async () => {
  await wrap(<PartnerApplyScreen />);
  await act(async () => fireEvent.press(screen.getByTestId('partner-apply-send')));
  expect(screen.getByTestId('partner-apply-error')).toHaveTextContent('Write your name.');
  await fireEvent.changeText(screen.getByTestId('partner-name'), 'Ravi Kumar');
  await fireEvent.press(screen.getByTestId('partner-skill-equipment'));
  await fireEvent.press(screen.getByTestId('partner-machine-tractor'));
  await fireEvent.press(await screen.findByTestId('partner-area-p1'));
  await fireEvent.press(screen.getByTestId('partner-radius-20'));
  await act(async () => fireEvent.press(screen.getByTestId('partner-apply-send')));
  expect(applyPartner).toHaveBeenCalledWith({ name: 'Ravi Kumar', phone: '+919811111111', skills: ['equipment'], machines: ['tractor'], centre: { lat: 25.76123, lng: 84.14988 }, radiusKm: 20 });
  expect(router.replace).toHaveBeenCalledWith('/partner');
});
