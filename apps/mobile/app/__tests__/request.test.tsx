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
  expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'drone' } });
});

it('F25 sends a labour request from GPS with the prefilled phone and shows the success screen', async () => {
  (sendRequest as jest.Mock).mockResolvedValue({ id: 'r1', email: 'sent' });
  await wrap(<RequestScreen />);
  expect(await screen.findByText(/Location found \(within 9 m\)/)).toBeTruthy();
  expect(screen.getByTestId('request-phone')).toHaveDisplayValue('9876543210');
  await fireEvent.changeText(screen.getByTestId('request-workers'), '3');
  await fireEvent.press(screen.getByTestId('request-send'));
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
  await fireEvent.press(screen.getByTestId('request-send'));
  expect(await screen.findByTestId('request-error')).toHaveTextContent(/5 requests today/);
  expect((sendRequest as jest.Mock).mock.calls[0][2]).toMatchObject({ type: 'scheme_help', refId: 'pm-kisan', plotId: 'p1' });
});

it('F36 My requests lists status', async () => {
  (loadMyRequests as jest.Mock).mockResolvedValue([{ id: 'r1', type: 'drone', status: 'in_progress', createdAt: new Date('2026-12-12T10:00:00Z') }]);
  await wrap(<MyRequestsScreen />);
  expect(await screen.findByTestId('request-r1-status')).toHaveTextContent(/Being arranged/);
  expect(screen.getByTestId('request-r1')).toHaveTextContent(/Drone spraying/);
});
