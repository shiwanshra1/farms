import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import RequestScreen from '../request';
import SevaScreen from '../(tabs)/seva';
import MyRequestsScreen from '../requests';
import { I18nProvider } from '@/i18n/context';
import { LimitError, loadMyRequests, sendRequest } from '@/features/requests/api';

let mockParams: Record<string, string> = { type: 'labour' };
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => mockParams }));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 25.761234, longitude: 84.149876, accuracy: 9 } })),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/plan/plan', () => ({ istToday: () => '2026-12-13' }));
jest.mock('@/features/profile/api', () => ({ farmerPlace: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia', zoneId: null, phone: '+919876543210' })) }));
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North field', centroid: { lat: 25.7, lng: 84.1 }, areaAcres: 2.5 }]),
}));
jest.mock('@/features/content/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { ...c, version: 'v1' }, from: 'cache', raw: '{}' })) };
});
jest.mock('@/features/requests/api', () => {
  class LimitError extends Error {}
  return { LimitError, sendRequest: jest.fn(), loadMyRequests: jest.fn() };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

beforeEach(() => {
  mockParams = { type: 'labour' };
  jest.clearAllMocks();
});

it('F24 tiles open F25 with the type', async () => {
  await wrap(<SevaScreen />);
  await fireEvent.press(screen.getByTestId('seva-drone'));
  expect(screen.getByTestId('seva-sheet-desc')).toHaveTextContent(/drone/);
  await fireEvent.press(screen.getByTestId('seva-go'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'drone' } });
});

it('F25 sends a labour request from GPS with the prefilled phone and shows the success screen', async () => {
  (sendRequest as jest.Mock).mockResolvedValue({ id: 'r1', email: 'sent' });
  await wrap(<RequestScreen />);
  expect(await screen.findByText(/Location found \(within 9 m\)/)).toBeTruthy();
  expect(screen.getByTestId('request-phone')).toHaveDisplayValue('9876543210');
  await fireEvent.changeText(screen.getByTestId('request-workers'), '3');
  await fireEvent(screen.getByTestId('request-send'), 'accessibilityTap');
  expect(await screen.findByTestId('request-sent')).toHaveTextContent(/within 24 hours/);
  const [farmerId, day, data] = (sendRequest as jest.Mock).mock.calls[0];
  expect([farmerId, day]).toEqual(['f1', '2026-12-13']);
  expect(data).toMatchObject({ type: 'labour', location: { lat: 25.76123, lng: 84.14988, accuracyM: 9 }, quantity: { workers: 3 }, callPhone: '+919876543210', districtId: 'up-ballia' });
});

it('F25 from F34 shows the scheme, can use a field, and blocks the 6th request with a message', async () => {
  mockParams = { type: 'scheme_help', refId: 'pm-kisan' };
  (sendRequest as jest.Mock).mockRejectedValue(new LimitError());
  await wrap(<RequestScreen />);
  expect(await screen.findByTestId('request-about')).toHaveTextContent(/PM-KISAN|Kisan/i);
  await fireEvent.press(await screen.findByTestId('request-where-p1'));
  await fireEvent(screen.getByTestId('request-send'), 'accessibilityTap');
  expect(await screen.findByTestId('request-error')).toHaveTextContent(/5 requests today/);
  expect((sendRequest as jest.Mock).mock.calls[0][2]).toMatchObject({ type: 'scheme_help', refId: 'pm-kisan', plotId: 'p1' });
});

it('U9 Seva shows four sections of icon tiles; a tile opens its line in a sheet, then the form with its type', async () => {
  await wrap(<SevaScreen />);
  for (const sec of ['help', 'build', 'land', 'paperwork']) expect(screen.getByTestId(`seva-section-${sec}`)).toBeTruthy();
  expect(screen.getByTestId('seva-section-land')).toHaveTextContent(/Sell land.*Buy land.*Give land on lease.*Take land on lease/);
  await fireEvent.press(screen.getByTestId('seva-land_sell'));
  expect(screen.getByTestId('seva-sheet-desc')).toHaveTextContent(/We find a buyer for your land/);
  await fireEvent.press(screen.getByTestId('seva-land_lease_in'));
  await fireEvent.press(screen.getByTestId('seva-go'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'land_lease_in' } });
});

it('U9 sell land: land fields, privacy note, no day chips; sends one request with the land map', async () => {
  mockParams = { type: 'land_sell' };
  (sendRequest as jest.Mock).mockResolvedValue({ id: 'r2', email: 'sent' });
  await wrap(<RequestScreen />);
  expect(await screen.findByTestId('request-land-note')).toHaveTextContent(/We do not publish your land or number/);
  expect(screen.queryByTestId('request-flexible')).toBeNull();
  expect(screen.queryByTestId('request-type-labour')).toBeNull();
  await fireEvent.press(await screen.findByTestId('request-where-p1'));
  await fireEvent.changeText(screen.getByTestId('land-area'), '2.5');
  await fireEvent.changeText(screen.getByTestId('land-price'), '1500000');
  await fireEvent.press(screen.getByTestId('land-water-tubewell'));
  await fireEvent.press(screen.getByTestId('land-road-yes'));
  await fireEvent.press(screen.getByTestId('land-docs-not_sure'));
  await fireEvent(screen.getByTestId('request-send'), 'accessibilityTap');
  expect(await screen.findByTestId('request-sent')).toBeTruthy();
  expect((sendRequest as jest.Mock).mock.calls[0][2]).toMatchObject({
    type: 'land_sell',
    plotId: 'p1',
    land: { areaAcres: 2.5, priceRs: 1500000, priceUnit: 'total', waterSource: 'tubewell', roadAccess: true, docsReady: 'not_sure' },
  });
});

it('U9 lease in: wanted range, rent per acre per year and purpose', async () => {
  mockParams = { type: 'land_lease_in' };
  (sendRequest as jest.Mock).mockResolvedValue({ id: 'r3', email: 'sent' });
  await wrap(<RequestScreen />);
  expect(await screen.findByText(/Location found/)).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('land-area-min'), '1');
  await fireEvent.changeText(screen.getByTestId('land-area-max'), '4');
  await fireEvent.changeText(screen.getByTestId('land-price'), '20000');
  await fireEvent.press(screen.getByTestId('land-purpose-farming'));
  await fireEvent(screen.getByTestId('request-send'), 'accessibilityTap');
  expect(await screen.findByTestId('request-sent')).toBeTruthy();
  expect((sendRequest as jest.Mock).mock.calls[0][2].land).toEqual({ areaMinAcres: 1, areaMaxAcres: 4, priceRs: 20000, priceUnit: 'per_acre_year', purpose: 'farming' });
});

it('F36 My requests lists status', async () => {
  (loadMyRequests as jest.Mock).mockResolvedValue([{ id: 'r1', type: 'drone', status: 'in_progress', createdAt: new Date('2026-12-12T10:00:00Z') }]);
  await wrap(<MyRequestsScreen />);
  expect(await screen.findByTestId('request-r1-status')).toHaveTextContent(/Being arranged/);
  expect(screen.getByTestId('request-r1')).toHaveTextContent(/Drone spraying/);
});
