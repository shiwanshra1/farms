import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import RoleScreen from '../onboarding/role';
import BuyerSetup from '../buyer/setup';
import BuyerHome from '../buyer/index';
import { I18nProvider } from '@/i18n/context';
import { chooseRoles, writeConsent } from '@/features/auth/api';
import { clearPending, markConsented } from '@/features/onboarding/storage';
import { loadBuyerProfile, saveBuyerProfile } from '@/features/buyer/api';
import { loadMyOrders } from '@/features/market/api';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{ useEffect: (cb: () => void, deps: unknown[]) => void }>('react');
  return { router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() }, useFocusEffect: (cb: () => void) => useEffect(cb, [cb]) };
});
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 25.76, longitude: 84.15, accuracy: 20 } })),
  Accuracy: { Balanced: 3 },
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-buyer', email: 'b@example.test' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({
  signOut: jest.fn(async () => undefined),
  chooseRoles: jest.fn(async () => ({ uid: 'u-buyer', role: 'buyer', roles: ['buyer', 'partner'], farmerId: null, claimsChanged: true })),
  writeConsent: jest.fn(async () => undefined),
}));
jest.mock('@/features/onboarding/storage', () => ({
  markConsented: jest.fn(async () => undefined),
  loadPending: jest.fn(async () => ({ noticeVersion: 'v1', purposes: ['core'], language: 'hi', agreedAt: '2026-12-19T10:00:00Z' })),
  clearPending: jest.fn(async () => undefined),
}));
jest.mock('@/features/content/api', () => ({
  loadContent: jest.fn(async () => ({ bundle: { districts: [{ id: 'up-ballia', stateId: 'UP', name: { en: 'Ballia', hi: 'बलिया' }, agroRegionId: 'r' }] } })),
}));
jest.mock('@/features/buyer/api', () => ({
  loadBuyerProfile: jest.fn(async () => null),
  saveBuyerProfile: jest.fn(async () => undefined),
  exportMyData: jest.fn(async () => '{}'),
  eraseMe: jest.fn(async () => undefined),
}));
jest.mock('@/features/market/api', () => ({ loadMyOrders: jest.fn(async () => ({ bought: [], sold: [], offered: [] })) }));
jest.mock('@/features/market/useCropNames', () => ({ useCropNames: () => ({ cropName: (k: string) => k }) }));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
beforeEach(() => jest.clearAllMocks());

describe('A39 buyer and worker sign-up', () => {
  it('0.3.1 Who are you (after sign-in): pick one or more; buyer and worker go on without a farm', async () => {
    await wrap(<RoleScreen />);
    await fireEvent.press(screen.getByTestId('role-continue'));
    expect(chooseRoles).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('role-worker'));
    await fireEvent.press(screen.getByTestId('role-buyer'));
    expect(screen.getByTestId('role-notice-buyer')).toBeTruthy();
    expect(screen.getByTestId('role-notice-worker')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('role-continue'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    // The first chosen role in show order (farmer, buyer, worker) is the one used first.
    expect(chooseRoles).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u-buyer' }), ['worker', 'buyer'], 'buyer');
    expect(writeConsent).not.toHaveBeenCalled();
    expect(clearPending).not.toHaveBeenCalled();
  });

  it('0.3.1 joining as a farmer writes the consent agreed before sign-in', async () => {
    (chooseRoles as jest.Mock).mockResolvedValueOnce({ uid: 'u-buyer', role: 'farmer', roles: ['farmer'], farmerId: 'f_1', claimsChanged: true });
    await wrap(<RoleScreen />);
    await fireEvent.press(screen.getByTestId('role-farmer'));
    await fireEvent.press(screen.getByTestId('role-continue'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(writeConsent).toHaveBeenCalledWith('f_1', expect.objectContaining({ noticeVersion: 'v1' }));
    expect(markConsented).toHaveBeenCalledWith('u-buyer');
    expect(clearPending).toHaveBeenCalled();
  });

  it('0.3.1 a failed save says so and keeps the choice', async () => {
    (chooseRoles as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await wrap(<RoleScreen />);
    await fireEvent.press(screen.getByTestId('role-buyer'));
    await fireEvent.press(screen.getByTestId('role-continue'));
    expect(await screen.findByTestId('role-error')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('buyer sign-up checks the fields, keeps only the map cell, stores the consent', async () => {
    await wrap(<BuyerSetup />);
    await fireEvent.press(screen.getByTestId('buyer-save'));
    expect(screen.getByTestId('buyer-error')).toHaveTextContent(/name/i);
    await fireEvent.changeText(screen.getByTestId('buyer-name'), 'Asha');
    await fireEvent.changeText(screen.getByTestId('buyer-phone'), '9800000011');
    await fireEvent.changeText(screen.getByTestId('buyer-village'), 'Rampur');
    await fireEvent.press(await screen.findByTestId('buyer-district-up-ballia'));
    await fireEvent.press(screen.getByTestId('buyer-locate'));
    await waitFor(() => expect(screen.queryByTestId('buyer-error')).toBeNull());
    await fireEvent.press(screen.getByTestId('buyer-save'));
    await waitFor(() => expect(saveBuyerProfile).toHaveBeenCalled());
    const [uid, doc, isNew] = jest.mocked(saveBuyerProfile).mock.calls[0]!;
    expect(uid).toBe('u-buyer');
    expect(isNew).toBe(true);
    expect(doc).toMatchObject({ name: 'Asha', phone: '+919800000011', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', consent: { noticeVersion: 'v1', language: 'hi' } });
    expect(doc.cell).toMatch(/^87/);
    expect(JSON.stringify(doc)).not.toMatch(/25\.76|84\.15/);
    expect(router.replace).toHaveBeenCalledWith('/buyer');
  });

  it('buyer home: no profile goes to sign-up; with one shows Buy, orders and My data', async () => {
    await wrap(<BuyerHome />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/buyer/setup'));
    jest.mocked(loadBuyerProfile).mockResolvedValue({ name: 'Asha', phone: '+919800000011', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', cell: 'x', consent: { noticeVersion: 'v1', at: new Date(), language: 'hi' } });
    await wrap(<BuyerHome />);
    expect(await screen.findByText(/Namaste, Asha/)).toBeTruthy();
    expect(loadMyOrders).toHaveBeenCalledWith('u-buyer', null);
    expect(await screen.findByTestId('buyer-no-orders')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('buyer-buy'));
    expect(router.push).toHaveBeenCalledWith('/market/buy');
    expect(screen.getByTestId('buyer-download')).toBeTruthy();
    expect(screen.getByTestId('buyer-delete')).toBeTruthy();
  });
});
