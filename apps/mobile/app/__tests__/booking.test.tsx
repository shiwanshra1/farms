import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { router } from 'expo-router';
import BookScreen from '../book/[service]';
import BookingScreen from '../booking/[id]';
import MyBookingsScreen from '../bookings';
import SevaScreen from '../(tabs)/seva';
import { I18nProvider } from '@/i18n/context';
import { cancelBooking, createBooking, loadMyBookings, loadRateCards, rateBooking, useBooking } from '@/features/bookings/api';

let mockParams: Record<string, string> = { service: 'labour' };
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
jest.mock('@/features/plan/plan', () => ({ istToday: () => '2026-12-19' }));
jest.mock('@/features/profile/api', () => ({ farmerPlace: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia', zoneId: 'z1', phone: '+919876543210' })) }));
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North field', centroid: { lat: 25.76123, lng: 84.14988 }, areaAcres: 2.5 }]),
}));
jest.mock('@/features/bookings/api', () => ({
  loadRateCards: jest.fn(async () => []),
  createBooking: jest.fn(),
  useBooking: jest.fn(),
  cancelBooking: jest.fn(async () => undefined),
  rateBooking: jest.fn(async () => undefined),
  loadMyBookings: jest.fn(async () => []),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const live = (patch: Record<string, unknown>) =>
  (useBooking as jest.Mock).mockReturnValue({
    loading: false,
    missing: false,
    booking: { id: 'b1', farmerId: 'f1', service: 'labour', workType: 'weeding', date: '2026-12-20', slot: 'morning', status: 'requested', broadcastRound: 0, offeredTo: [], estimate: { minRs: 1200, maxRs: 1500, feeRs: 75 }, ...patch },
  });

beforeEach(() => {
  mockParams = { service: 'labour' };
  jest.clearAllMocks();
});

it('Seva: the help tiles book directly, with the team request as the fallback', async () => {
  await wrap(<SevaScreen />);
  await fireEvent.press(screen.getByTestId('seva-labour'));
  await fireEvent.press(screen.getByTestId('seva-book'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/book/[service]', params: { service: 'labour' } });
  await fireEvent.press(screen.getByTestId('seva-drip'));
  expect(screen.queryByTestId('seva-book')).toBeNull();
  await fireEvent.press(screen.getByTestId('seva-my-bookings'));
  expect(router.push).toHaveBeenCalledWith('/bookings');
});

it('books workers: first field preselected, the estimate with its fee line, confirm creates the booking and opens its status', async () => {
  (loadRateCards as jest.Mock).mockResolvedValue([{ zoneId: 'z1', service: 'labour', unit: 'worker_day', priceRs: { min: 400, max: 500 }, fee: { kind: 'pct', value: 5 } }]);
  (createBooking as jest.Mock).mockResolvedValue({ id: 'b9', rung: true });
  await wrap(<BookScreen />);
  expect(await screen.findByTestId('book-phone')).toHaveDisplayValue('9876543210');
  await fireEvent.press(screen.getByTestId('book-work-weeding'));
  await fireEvent.press(screen.getByTestId('book-date-2026-12-20'));
  await fireEvent.press(screen.getByTestId('book-slot-full_day'));
  await fireEvent.changeText(screen.getByTestId('book-workers'), '3');
  expect(screen.getByTestId('book-estimate-range')).toHaveTextContent('₹1,200 – ₹1,500');
  expect(screen.getByTestId('book-estimate-fee')).toHaveTextContent('Includes platform fee ₹75');
  expect(loadRateCards).toHaveBeenCalledWith('z1', 'labour');
  await fireEvent.press(screen.getByTestId('book-confirm'));
  const data = (createBooking as jest.Mock).mock.calls[0][0];
  expect(data).toMatchObject({ farmerId: 'f1', zoneId: 'z1', service: 'labour', plotId: 'p1', workType: 'weeding', date: '2026-12-20', slot: 'full_day', quantity: { workers: 3 }, status: 'requested', broadcastRound: 0, offeredTo: [], estimate: { minRs: 1200, maxRs: 1500, feeRs: 75 }, callPhone: '+919876543210' });
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/booking/[id]', params: { id: 'b9' } });
});

it('says what is missing and shows "partner will tell" with no rate card', async () => {
  mockParams = { service: 'equipment' };
  await wrap(<BookScreen />);
  await screen.findByTestId('book-phone');
  expect(screen.getByTestId('book-estimate-none')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('book-confirm'));
  expect(await screen.findByTestId('book-error')).toHaveTextContent('Choose the work.');
  expect(createBooking).not.toHaveBeenCalled();
});

it('requested: finding a partner, free cancel', async () => {
  live({});
  await wrap(<BookingScreen />);
  expect(screen.getByTestId('booking-status-word')).toHaveTextContent('Finding a partner');
  expect(screen.queryByTestId('booking-partner')).toBeNull();
  await act(async () => fireEvent.press(screen.getByTestId('booking-cancel')));
  expect(cancelBooking).toHaveBeenCalledWith('b1');
});

it('assigned: partner first name and call; cancelling needs a reason', async () => {
  live({ status: 'assigned', partnerId: 'pa', partnerName: 'Ravi', partnerPhone: '+919811111111' });
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await wrap(<BookingScreen />);
  expect(screen.getByTestId('booking-partner-name')).toHaveTextContent('Ravi');
  await fireEvent.press(screen.getByTestId('booking-call'));
  expect(open).toHaveBeenCalledWith('tel:+919811111111');
  await fireEvent.press(screen.getByTestId('booking-cancel'));
  expect(screen.getByTestId('booking-cancel-send').props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.changeText(screen.getByTestId('booking-cancel-reason'), 'Rain today');
  await act(async () => fireEvent.press(screen.getByTestId('booking-cancel-send')));
  expect(cancelBooking).toHaveBeenCalledWith('b1', 'Rain today');
});

it('started: no cancel here', async () => {
  live({ status: 'started', partnerName: 'Ravi' });
  await wrap(<BookingScreen />);
  expect(screen.queryByTestId('booking-cancel')).toBeNull();
  expect(screen.getByText(/cannot be cancelled here/)).toBeTruthy();
});

it('done: rate 1–5 with chips', async () => {
  live({ status: 'done', partnerName: 'Ravi', priceRs: 1400 });
  await wrap(<BookingScreen />);
  expect(screen.getByText('Price ₹1,400')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('booking-star-4'));
  await fireEvent.press(screen.getByTestId('booking-chip-on_time'));
  await act(async () => fireEvent.press(screen.getByTestId('booking-rate-send')));
  expect(rateBooking).toHaveBeenCalledWith('b1', 4, ['on_time']);
});

it('dispatch: tells the farmer the team is arranging it', async () => {
  live({ status: 'dispatch', broadcastRound: 3 });
  await wrap(<BookingScreen />);
  expect(screen.getByTestId('booking-status')).toHaveTextContent(/Our team will call you/);
});

it('my bookings lists the newest and opens one', async () => {
  (loadMyBookings as jest.Mock).mockResolvedValue([{ id: 'b1', service: 'drone', workType: 'spraying', date: '2026-12-20', status: 'assigned' }]);
  await wrap(<MyBookingsScreen />);
  await fireEvent.press(await screen.findByTestId('bookings-b1'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/booking/[id]', params: { id: 'b1' } });
});
