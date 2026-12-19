import { render, screen } from '@testing-library/react-native';
import Gate from '../index';
import { bootstrap, loginRole } from '@/features/auth/api';
import { loadMyRoles } from '@/features/onboarding/storage';
import { loadBuyerProfile } from '@/features/buyer/api';

let mockSession: { status: string; user?: { uid: string } } = { status: 'signedOut' };
jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories must require lazily
  const { Text } = require('react-native') as { Text: React.ComponentType<{ testID?: string; children?: React.ReactNode }> };
  return { Redirect: ({ href }: { href: string }) => <Text testID="redirect">{href}</Text> };
});
jest.mock('@/i18n/context', () => ({ useT: () => ({ ready: true, chosen: true, lang: 'hi', t: (k: string) => k }) }));
jest.mock('@/features/auth/session', () => ({ useSession: () => mockSession }));
jest.mock('@/features/auth/api', () => ({
  agentZones: jest.fn(async () => null),
  bootstrap: jest.fn(async () => ({ uid: 'u1', role: 'farmer', roles: [], farmerId: null, claimsChanged: false })),
  currentFarmerId: jest.fn(async () => 'f_1'),
  hasCurrentConsent: jest.fn(async () => true),
  loginRole: jest.fn(async () => 'farmer'),
}));
jest.mock('@/features/buyer/api', () => ({ loadBuyerProfile: jest.fn(async () => ({ name: 'Asha' })) }));
jest.mock('@/features/onboarding/storage', () => ({
  loadMyRoles: jest.fn(async () => ['farmer']),
  isFarmDone: jest.fn(async () => true),
  isMarkedConsented: jest.fn(async () => true),
  isMarkedProfiled: jest.fn(async () => true),
  markConsented: jest.fn(),
  markFarmDone: jest.fn(),
  markProfiled: jest.fn(),
}));
jest.mock('@/features/profile/api', () => ({ farmerState: jest.fn(async () => 'UP') }));
jest.mock('@/features/plots/api', () => ({ hasSavedPlots: jest.fn(async () => true) }));
jest.mock('@/features/plots/drafts', () => ({ loadDrafts: jest.fn(async () => []) }));

const signedIn = () => (mockSession = { status: 'signedIn', user: { uid: 'u1' } });
beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { status: 'signedOut' };
});

describe('0.3.1 start gate: plain Google sign-in, roles chosen after', () => {
  it('signed out goes straight to the notice (no role question before sign-in)', async () => {
    await render(<Gate />);
    expect(await screen.findByTestId('redirect')).toHaveTextContent('/onboarding/consent');
  });

  it('a new login that has not chosen opens Who are you', async () => {
    signedIn();
    (loadMyRoles as jest.Mock).mockResolvedValueOnce(null);
    await render(<Gate />);
    expect(await screen.findByTestId('redirect')).toHaveTextContent('/onboarding/role');
    expect(bootstrap).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['buyer with a profile', 'buyer', { name: 'Asha' }, '/buyer'],
    ['buyer before sign-up', 'buyer', null, '/buyer/setup'],
    ['farm worker', 'partner', null, '/partner'],
    ['farmer', 'farmer', null, '/today'],
  ])('the role in use decides the home: %s', async (_name, role, profile, home) => {
    signedIn();
    (loginRole as jest.Mock).mockResolvedValueOnce(role);
    (loadBuyerProfile as jest.Mock).mockResolvedValueOnce(profile);
    await render(<Gate />);
    expect(await screen.findByTestId('redirect')).toHaveTextContent(home as string);
    expect(bootstrap).not.toHaveBeenCalled(); // roles kept on the phone: no call
  });
});
