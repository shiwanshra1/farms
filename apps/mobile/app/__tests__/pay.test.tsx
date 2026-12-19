import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import BookingScreen from '../booking/[id]';
import PartnerJobScreen from '../partner/job/[id]';
import SetupProjectScreen from '../setup/project/[id]';
import { I18nProvider } from '@/i18n/context';
import { useBooking } from '@/features/bookings/api';
import { loadContent } from '@/features/content/api';
import { moveJob } from '@/features/partner/api';
import { markBookingPaid, markSetupPaid } from '@/features/pay/api';
import { useProject } from '@/features/setup/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => mockParams }));
jest.mock('@/features/bookings/api', () => ({ useBooking: jest.fn(), cancelBooking: jest.fn(), rateBooking: jest.fn() }));
jest.mock('@/features/partner/api', () => ({ moveJob: jest.fn(async () => undefined), rateFarmer: jest.fn(async () => undefined) }));
jest.mock('@/features/pay/api', () => ({ markBookingPaid: jest.fn(async () => undefined), markSetupPaid: jest.fn(async () => undefined) }));
jest.mock('@/features/setup/api', () => ({ useProject: jest.fn(), answerQuote: jest.fn() }));
jest.mock('@/features/content/api', () => ({ loadContent: jest.fn() }));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const INTENT = 'upi://pay?pa=ravi.k@okaxis&pn=Ravi&am=1400.00&tr=BKb1&tn=Anvaddya%20booking%20b1&cu=INR';
const live = (patch: Record<string, unknown>) =>
  jest.mocked(useBooking).mockReturnValue({
    loading: false,
    missing: false,
    booking: { id: 'b1', farmerId: 'f1', service: 'labour', workType: 'weeding', date: '2026-12-20', slot: 'morning', status: 'done', broadcastRound: 0, offeredTo: [], partnerId: 'pa', partnerName: 'Ravi', partnerPhone: '+919811111111', partnerUpi: 'ravi.k@okaxis', priceRs: 1400, callPhone: '+919800000000', location: { lat: 25.7, lng: 84.1 }, h3Cell: 'c', ...patch } as never,
  });
const quote = { lines: [{ item: 'Drip kit', qty: 1, unitRs: 65000 }], totalRs: 65000, subsidyRs: 20000, validTill: '2027-01-15', status: 'accepted' as const };

beforeEach(() => {
  mockParams = { id: 'b1' };
  jest.clearAllMocks();
});

describe('A30 UPI pay', () => {
  it('farmer: done job → Pay by UPI app opens the intent; QR renders; I paid with the ref is one write', async () => {
    live({});
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await wrap(<BookingScreen />);
    expect(screen.getByTestId('booking-pay')).toHaveTextContent(/Pay ₹1,400/);
    await fireEvent.press(screen.getByTestId('booking-pay-upi'));
    expect(open).toHaveBeenCalledWith(INTENT);
    await fireEvent.press(screen.getByTestId('booking-pay-qr'));
    expect(screen.getByTestId('booking-pay-qrcode')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('booking-pay-ipaid'));
    await fireEvent.changeText(screen.getByTestId('booking-pay-ref'), 'bad ref!');
    await fireEvent.press(screen.getByTestId('booking-pay-confirm'));
    expect(screen.getByTestId('booking-pay-error')).toHaveTextContent(/letters and numbers/);
    await fireEvent.changeText(screen.getByTestId('booking-pay-ref'), '4123 4567 8901');
    await fireEvent.press(screen.getByTestId('booking-pay-confirm'));
    await waitFor(() => expect(markBookingPaid).toHaveBeenCalledWith('b1', '412345678901'));
  });

  it('farmer: after I paid the card says so; once paid it says Payment received', async () => {
    live({ payerMark: { at: new Date(), upiRef: '412345678901' } });
    await wrap(<BookingScreen />);
    expect(screen.getByTestId('booking-pay-marked')).toHaveTextContent(/Waiting for Ravi/);
    expect(screen.queryByTestId('booking-pay-ipaid')).toBeNull();
  });

  it('farmer: paid booking shows Payment received and no pay card', async () => {
    live({ status: 'paid' });
    await wrap(<BookingScreen />);
    expect(screen.getByTestId('booking-paid')).toHaveTextContent('Payment received');
    expect(screen.queryByTestId('booking-pay')).toBeNull();
  });

  it('partner: sees the farmer said they paid, a collect QR, and Payment received moves it to paid', async () => {
    live({ payerMark: { at: new Date(), upiRef: '412345678901' } });
    await wrap(<PartnerJobScreen />);
    expect(screen.getByTestId('partner-job-payer-mark')).toHaveTextContent(/says they paid \(412345678901\)/);
    expect(screen.getByTestId('partner-job-qr')).toBeTruthy();
    expect(screen.getByTestId('partner-job-next')).toHaveTextContent(/Payment received/);
    await fireEvent.press(screen.getByTestId('partner-job-next'));
    expect(moveJob).toHaveBeenCalledWith('b1', 'paid', undefined);
  });

  it('setup: accepted quote → due, pay part of it to the company UPI ID, I paid records the amount', async () => {
    mockParams = { id: 'sp1' };
    jest.mocked(loadContent).mockResolvedValue({ bundle: { payTo: { upiId: 'anvaddya@ybl', name: 'Anvaddya Farms' } } } as never);
    jest.mocked(useProject).mockReturnValue({ project: { id: 'sp1', farmerId: 'f1', kind: 'drip', stage: 'build', quote, payments: [{ amountRs: 5000, at: new Date(), method: 'upi', confirmedBy: 'staff' }] } as never, loading: false });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await wrap(<SetupProjectScreen />);
    expect(await screen.findByTestId('setup-due')).toHaveTextContent('Left to pay: ₹40,000');
    expect(screen.getByTestId('setup-upi')).toHaveTextContent(/Pay ₹40,000/);
    await fireEvent.changeText(screen.getByTestId('setup-pay-amount'), '50000');
    expect(screen.getByTestId('setup-pay-amount-error')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('setup-pay-amount'), '10000');
    await fireEvent.press(screen.getByTestId('setup-upi-upi'));
    expect(open).toHaveBeenCalledWith('upi://pay?pa=anvaddya@ybl&pn=Anvaddya%20Farms&am=10000.00&tr=SPsp1&tn=Anvaddya%20setup%20sp1&cu=INR');
    await fireEvent.press(screen.getByTestId('setup-upi-ipaid'));
    await fireEvent.press(screen.getByTestId('setup-upi-confirm'));
    await waitFor(() => expect(markSetupPaid).toHaveBeenCalledWith('sp1', 10000, undefined));
  });

  it('setup: no company UPI ID yet → ask our team instead of a Pay button', async () => {
    mockParams = { id: 'sp1' };
    jest.mocked(loadContent).mockResolvedValue({ bundle: { payTo: { upiId: '', name: 'Anvaddya Farms' } } } as never);
    jest.mocked(useProject).mockReturnValue({ project: { id: 'sp1', farmerId: 'f1', kind: 'drip', stage: 'build', quote, payments: [] } as never, loading: false });
    await wrap(<SetupProjectScreen />);
    expect(await screen.findByTestId('setup-pay-ask')).toBeTruthy();
    expect(screen.queryByTestId('setup-upi')).toBeNull();
  });
});
