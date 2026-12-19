import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { I18nProvider } from '@/i18n/context';
import { RoleSwitcher } from '../RoleSwitcher';
import { firstActive, toggle } from '../roles';
import { bootstrap, chooseRoles } from '@/features/auth/api';
import { loadMyRoles } from '@/features/onboarding/storage';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({
  bootstrap: jest.fn(async () => ({ uid: 'u1', role: 'farmer', roles: ['farmer'], farmerId: 'f_1', claimsChanged: false })),
  chooseRoles: jest.fn(async () => ({})),
  loginRole: jest.fn(async () => 'farmer'),
}));
jest.mock('@/features/onboarding/storage', () => ({ loadMyRoles: jest.fn(async () => ['farmer', 'buyer']) }));

const wrap = () => render(<I18nProvider initial="en"><RoleSwitcher /></I18nProvider>);
beforeEach(() => jest.clearAllMocks());

describe('0.3.1 My roles (one person: farmer, buyer and farm worker)', () => {
  it('picks the first role in show order and toggles choices', () => {
    expect(firstActive(['worker', 'buyer'])).toBe('buyer');
    expect(firstActive(['worker', 'farmer'])).toBe('farmer');
    expect(firstActive([])).toBeNull();
    expect(toggle(['buyer'], 'buyer')).toEqual([]);
    expect(toggle(['buyer'], 'worker')).toEqual(['buyer', 'worker']);
  });

  it('shows the role in use, switches to a held role, and joins a new one', async () => {
    await wrap();
    expect(await screen.findByTestId('my-role-farmer-inuse')).toBeTruthy();
    expect(screen.getByTestId('my-role-buyer-switch')).toBeTruthy();
    expect(screen.getByTestId('my-role-worker-join')).toBeTruthy();
    expect(bootstrap).not.toHaveBeenCalled(); // roles kept on the phone: no call

    await fireEvent.press(screen.getByTestId('my-role-buyer-switch'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(chooseRoles).toHaveBeenCalledWith({ uid: 'u1' }, [], 'buyer');

    await fireEvent.press(screen.getByTestId('my-role-worker-join'));
    await waitFor(() => expect(chooseRoles).toHaveBeenCalledWith({ uid: 'u1' }, ['worker'], 'worker'));
  });

  it('asks the server once when the phone has no roles', async () => {
    (loadMyRoles as jest.Mock).mockResolvedValueOnce(null);
    await wrap();
    expect(await screen.findByTestId('my-role-farmer-inuse')).toBeTruthy();
    expect(bootstrap).toHaveBeenCalledTimes(1);
  });

  it('is hidden for a team login (no roles)', async () => {
    (loadMyRoles as jest.Mock).mockResolvedValueOnce(null);
    (bootstrap as jest.Mock).mockResolvedValueOnce({ uid: 'u1', role: 'agent', roles: [], farmerId: null, claimsChanged: false });
    await wrap();
    await waitFor(() => expect(bootstrap).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('my-roles')).toBeNull();
  });

  it('says so when switching fails', async () => {
    (chooseRoles as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await wrap();
    await fireEvent.press(await screen.findByTestId('my-role-buyer-switch'));
    expect(await screen.findByTestId('my-roles-error')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
