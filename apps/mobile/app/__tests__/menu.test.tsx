import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import MoreScreen from '../(tabs)/more';
import MenuScreen from '../menu';
import { I18nProvider } from '@/i18n/context';
import { signOut } from '@/features/auth/api';
import { loadDetails } from '@/features/me/api';
import { farmerCode, MENU } from '@/features/nav/menu';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useFocusEffect: jest.fn(),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1AbC9xyz'), signOut: jest.fn(async () => undefined) }));
jest.mock('@/features/me/api', () => ({
  loadDetails: jest.fn(async () => ({ name: 'Ramesh', villageName: 'Rampur', districtId: null, stateId: 'UP', language: 'en', phone: null, email: null, channels: [] })),
}));
jest.mock('@/features/today/api', () => ({ actedAlerts: jest.fn(async () => new Set(['acted1'])) }));

const wrap = (ui: ReactNode) => <I18nProvider initial="en">{ui}</I18nProvider>;

beforeEach(() => jest.clearAllMocks());

describe('U3 menu and More', () => {
  it('menu list never has a developer entry', () => {
    expect(MENU.map((m) => String(typeof m.href === 'string' ? m.href : m.href.pathname)).some((h) => h.startsWith('/dev'))).toBe(false);
  });

  it('hamburger menu: profile card (name, place, farmer code) from the cached profile, and sign out', async () => {
    await render(wrap(<MenuScreen />));
    expect(await screen.findByText('Ramesh')).toBeTruthy();
    expect(loadDetails).toHaveBeenCalledWith('f1AbC9xyz', { cacheFirst: true });
    expect(screen.getByTestId('menu-place')).toHaveTextContent('Rampur');
    expect(screen.getByTestId('menu-code')).toHaveTextContent(`Farmer ID ${farmerCode('f1AbC9xyz')}`);
    await fireEvent.press(screen.getByTestId('menu-requests'));
    expect(router.push).toHaveBeenCalledWith('/requests');
    await fireEvent.press(screen.getByTestId('menu-signout'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(signOut).toHaveBeenCalled();
  });

  it('More tab: profile, the grouped list and every Coming soon feature behind one row', async () => {
    await render(wrap(<MoreScreen />));
    expect(await screen.findByText('Ramesh')).toBeTruthy();
    for (const g of ['farm', 'services', 'account', 'about']) expect(screen.getByTestId(`menu-group-${g}`)).toBeTruthy();
    expect(screen.getByTestId('menu-group-account')).toHaveTextContent(/privacy/);
    expect(screen.getByTestId('soon-row-all')).toHaveTextContent(/14 features on the way/);
    expect(screen.queryByTestId('soon-tile-crop_doctor')).toBeNull();
    await fireEvent.press(screen.getByTestId('soon-row-all'));
    expect(screen.getByTestId('soon-tile-crop_doctor')).toBeTruthy();
    expect(screen.getByTestId('soon-tile-abroad')).toBeTruthy();
    expect(screen.getByText('MARKETPLACE')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('soon-tile-sell_produce'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/soon/[key]', params: { key: 'sell_produce' } });
    expect(screen.queryByText(/developer/i)).toBeNull();
  });

  it('farmer code is 6 letters/digits, upper case', () => {
    expect(farmerCode('f1AbC9xyz')).toBe('F1ABC9');
    expect(farmerCode('a-b_c')).toBe('ABC');
  });
});

