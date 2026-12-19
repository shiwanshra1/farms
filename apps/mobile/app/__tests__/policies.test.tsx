import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import PoliciesScreen from '../policies';
import { I18nProvider } from '@/i18n/context';
import { addPolicy, loadPolicies, removePolicy, syncPolicyReminders } from '@/features/policies/api';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-f1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/alerts/notifications', () => ({ ensurePermission: jest.fn(async () => true) }));
jest.mock('@/features/settings/settings', () => ({ ...jest.requireActual<object>('@/features/settings/settings'), loadSettings: jest.fn(async () => ({ reminderHour: 7 })) }));
jest.mock('@/features/today/api', () => {
  const home = { crops: [{ cropId: 'wheat' }] };
  return { useHome: () => ({ home }) };
});
jest.mock('@/features/market/useCropNames', () => {
  const crops = [{ id: 'wheat' }, { id: 'paddy' }];
  const names: Record<string, string> = { wheat: 'Wheat', paddy: 'Paddy' };
  return { useCropNames: () => ({ crops, cropName: (id: string) => names[id] ?? null }) };
});
jest.mock('@/features/policies/api', () => ({
  loadPolicies: jest.fn(async () => []),
  addPolicy: jest.fn(async () => undefined),
  removePolicy: jest.fn(async () => undefined),
  syncPolicyReminders: jest.fn(async () => undefined),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

beforeEach(() => jest.clearAllMocks());

describe('A35 Add my policy', () => {
  it('adds a policy from my running crop; refuses a missing number; reminders rescheduled', async () => {
    await wrap(<PoliciesScreen />);
    expect(await screen.findByTestId('policies-none')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('policies-add'));
    await fireEvent.press(screen.getByTestId('policy-scheme-pmfby'));
    expect(screen.queryByTestId('policy-crop-paddy')).toBeNull();
    await fireEvent.press(screen.getByTestId('policy-crop-wheat'));
    await fireEvent.press(screen.getByTestId('policy-season-rabi'));
    await fireEvent.press(screen.getByTestId('policy-save'));
    expect(await screen.findByTestId('policy-error')).toHaveTextContent('Enter the policy number.');
    await fireEvent.changeText(screen.getByTestId('policy-no'), 'PM-2026-1');
    await fireEvent.changeText(screen.getByTestId('policy-insurer'), 'AIC');
    await fireEvent.changeText(screen.getByTestId('policy-expiry'), '2027-04-30');
    jest.mocked(loadPolicies).mockResolvedValueOnce([{ id: 'p1', scheme: 'pmfby', policyNo: 'PM-2026-1', insurer: 'AIC', cropId: 'wheat', season: 'rabi', year: 2026, expiry: '2027-04-30' }]);
    await fireEvent.press(screen.getByTestId('policy-save'));
    await waitFor(() => expect(addPolicy).toHaveBeenCalledWith('f1', expect.objectContaining({ scheme: 'pmfby', policyNo: 'PM-2026-1', insurer: 'AIC', cropId: 'wheat', season: 'rabi', expiry: '2027-04-30' })));
    expect(await screen.findByTestId('policy-p1')).toHaveTextContent(/PM Fasal Bima Yojana · Wheat/);
    const last = jest.mocked(syncPolicyReminders).mock.calls.at(-1)!;
    expect(last[0].map((r) => r.id)).toEqual(expect.arrayContaining(['policy:p1:1']));
    expect(last[1](last[0].find((r) => r.daysLeft === 7) ?? last[0][0]!).body).toMatch(/PM-2026-1 ends/);
  });

  it('another crop shows the full list; remove deletes and reschedules', async () => {
    jest.mocked(loadPolicies).mockResolvedValue([{ id: 'p1', scheme: 'other', policyNo: 'X-1', insurer: 'ABC', cropId: 'paddy', season: 'kharif', year: 2026 }]);
    await wrap(<PoliciesScreen />);
    expect(await screen.findByTestId('policy-p1')).toHaveTextContent(/Paddy/);
    await fireEvent.press(screen.getByTestId('policies-add'));
    await fireEvent.press(screen.getByTestId('policy-crop-more'));
    expect(screen.getByTestId('policy-crop-paddy')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('policy-p1-delete'));
    await waitFor(() => expect(removePolicy).toHaveBeenCalledWith('f1', 'p1'));
    expect(jest.mocked(syncPolicyReminders).mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
