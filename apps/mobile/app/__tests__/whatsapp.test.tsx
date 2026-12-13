// These tests cover the parked WhatsApp login (switched off by default since 13 Dec).
process.env.EXPO_PUBLIC_WHATSAPP_LOGIN = '1';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { router } from 'expo-router';
import WhatsappSignInScreen from '../onboarding/whatsapp';
import LinkWhatsappScreen from '../link-whatsapp';
import ProfileScreen from '../profile';
import { I18nProvider } from '@/i18n/context';
import { finishWhatsappLink, linkedLogins, linkGoogle, SignInFailure, signInWithWhatsapp, writeConsent } from '@/features/auth/api';
import { startWa, waStatus } from '@/features/auth/whatsapp';
import { markConsented } from '@/features/onboarding/storage';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => {
  class MockSignInFailure extends Error {
    reason: string;
    constructor(reason: string) {
      super(reason);
      this.reason = reason;
    }
  }
  return {
    SignInFailure: MockSignInFailure,
    signInWithWhatsapp: jest.fn(async () => ({ uid: 'wa_1', farmerId: 'f1' })),
    finishWhatsappLink: jest.fn(async () => undefined),
    writeConsent: jest.fn(async () => undefined),
    linkedLogins: jest.fn(async () => ({ google: true, whatsapp: false })),
    linkGoogle: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
    currentFarmerId: jest.fn(async () => 'f1'),
  };
});
jest.mock('@/features/me/api', () => ({
  loadDetails: jest.fn(async () => ({ name: 'Sita', villageName: '', districtId: null, stateId: null, language: 'en', phone: null, email: null, channels: ['app'] })),
}));
jest.mock('@/features/auth/whatsapp', () => {
  const actual = jest.requireActual('@/features/auth/whatsapp');
  return { ...actual, startWa: jest.fn(), waStatus: jest.fn() };
});
jest.mock('@/features/onboarding/storage', () => ({
  loadPending: jest.fn(async () => ({ purposes: { core: true }, at: '2026-12-13' })),
  markConsented: jest.fn(async () => undefined),
  clearPending: jest.fn(async () => undefined),
}));

const session = { sid: 'a'.repeat(32), code: '4821', waLink: 'https://wa.me/911234567890?text=LOGIN%204821' };
const wrap = (el: React.ReactElement) => <I18nProvider initial="en">{el}</I18nProvider>;
const tick = async () => {
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
};

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse('2026-12-13T10:00:00.000Z') });
  jest.clearAllMocks();
  mockParams = {};
  (startWa as jest.Mock).mockResolvedValue({ ...session, expiresAt: '2026-12-13T10:10:00.000Z' });
  (waStatus as jest.Mock).mockResolvedValue({ status: 'pending' });
});
afterEach(() => jest.useRealTimers());

describe('F03 Verify on WhatsApp', () => {
  it('shows the code, opens wa.me, polls and signs in with consent', async () => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(wrap(<WhatsappSignInScreen />));
    expect(await screen.findByText('LOGIN 4821')).toBeTruthy();
    expect(screen.getByTestId('wa-waiting')).toHaveTextContent(/10:00/);
    await fireEvent.press(screen.getByTestId('wa-open'));
    expect(Linking.openURL).toHaveBeenCalledWith(session.waLink);

    await tick();
    expect(waStatus).toHaveBeenCalledWith(session.sid);
    expect(signInWithWhatsapp).not.toHaveBeenCalled();

    (waStatus as jest.Mock).mockResolvedValue({ status: 'verified', customToken: 'ct', isNewUser: true });
    await tick();
    expect(signInWithWhatsapp).toHaveBeenCalledWith('ct', 'en');
    expect(writeConsent).toHaveBeenCalledWith('f1', expect.objectContaining({ purposes: { core: true } }));
    expect(markConsented).toHaveBeenCalledWith('wa_1');
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('offers a new code when the session expires', async () => {
    (waStatus as jest.Mock).mockResolvedValue({ status: 'expired' });
    await render(wrap(<WhatsappSignInScreen />));
    await screen.findByText('LOGIN 4821');
    await tick();
    expect(screen.getByTestId('wa-problem')).toHaveTextContent(/expired/);
    await fireEvent.press(screen.getByTestId('wa-again'));
    expect(startWa).toHaveBeenCalledTimes(2);
  });

  it('explains the hourly limit', async () => {
    const { WaStartError } = jest.requireActual('@/features/auth/whatsapp');
    (startWa as jest.Mock).mockRejectedValue(new WaStartError('tooMany'));
    await render(wrap(<WhatsappSignInScreen />));
    expect(await screen.findByTestId('wa-problem')).toHaveTextContent(/hour/);
  });
});

describe('F36 linking', () => {
  it('links WhatsApp to the same account and returns to the profile', async () => {
    await render(wrap(<LinkWhatsappScreen />));
    await screen.findByText('LOGIN 4821');
    expect(startWa).toHaveBeenCalledWith('link', { uid: 'u1' });
    (waStatus as jest.Mock).mockResolvedValue({ status: 'verified', customToken: 'ct', isNewUser: false });
    await tick();
    expect(finishWhatsappLink).toHaveBeenCalledWith('ct', 'en');
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/profile', params: { linked: 'whatsapp' } });
  });

  it('says when the phone belongs to another account', async () => {
    (waStatus as jest.Mock).mockResolvedValue({ status: 'conflict' });
    await render(wrap(<LinkWhatsappScreen />));
    await screen.findByText('LOGIN 4821');
    await tick();
    expect(screen.getByTestId('wa-problem')).toHaveTextContent(/another account/);
    expect(screen.queryByTestId('wa-again')).toBeNull();
  });

  it('profile shows logins and offers only the missing link', async () => {
    await render(wrap(<ProfileScreen />));
    expect(await screen.findByTestId('login-google')).toHaveTextContent(/Google: linked$/);
    expect(screen.getByTestId('login-whatsapp')).toHaveTextContent(/WhatsApp: not linked$/);
    expect(screen.queryByTestId('link-google')).toBeNull();
    await fireEvent.press(screen.getByTestId('link-whatsapp'));
    expect(router.push).toHaveBeenCalledWith('/link-whatsapp');
  });

  it('a WhatsApp user links Google; a Google account in use is refused', async () => {
    (linkedLogins as jest.Mock).mockResolvedValue({ google: false, whatsapp: true });
    (linkGoogle as jest.Mock).mockRejectedValueOnce(new SignInFailure('inUse'));
    await render(wrap(<ProfileScreen />));
    await fireEvent.press(await screen.findByTestId('link-google'));
    expect(await screen.findByTestId('profile-note')).toHaveTextContent(/already belongs/);
    await fireEvent.press(screen.getByTestId('link-google'));
    expect(await screen.findByTestId('profile-note')).toHaveTextContent(/now linked/);
    expect(screen.queryByTestId('link-google')).toBeNull();
  });
});
