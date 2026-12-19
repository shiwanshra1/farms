import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import SoonScreen from '../soon/[key]';
import PrivacyScreen from '../privacy';
import MessageScreen from '../message';
import ProfileScreen from '../profile';
import ProfileEditScreen from '../profile-edit';
import { I18nProvider } from '@/i18n/context';
import { loadNotifyMe, saveDetails, setNotifyMe, setPurposes } from '@/features/me/api';
import { loadPlots } from '@/features/plots/api';
import { sendRequest } from '@/features/requests/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({
  SignInFailure: class extends Error {},
  currentFarmerId: jest.fn(async () => 'f1'),
  linkedLogins: jest.fn(async () => ({ google: true, whatsapp: true })),
  linkGoogle: jest.fn(),
  signOut: jest.fn(async () => undefined),
}));
jest.mock('@/features/me/api', () => ({
  loadDetails: jest.fn(async () => ({ name: 'Ramesh', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', language: 'en', phone: '+919876543210', email: null, channels: ['app'] })),
  saveDetails: jest.fn(async () => undefined),
  currentPurposes: jest.fn(async () => ['core']),
  setPurposes: jest.fn(async () => ['app', 'whatsapp']),
  loadNotifyMe: jest.fn(async () => ['setup_projects']),
  setNotifyMe: jest.fn(async () => undefined),
}));
jest.mock('@/features/plan/plan', () => ({ istToday: () => '2026-12-13' }));
jest.mock('@/features/profile/api', () => ({ farmerPlace: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia', zoneId: null, phone: '+919876543210' })) }));
jest.mock('@/features/plots/api', () => ({ loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North', centroid: { lat: 25.712345678, lng: 84.112345678 }, areaAcres: 2 }]) }));
jest.mock('@/features/requests/api', () => {
  class MockLimitError extends Error {}
  return { LimitError: MockLimitError, sendRequest: jest.fn(async () => ({ id: 'r1', email: 'sent' })) };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

describe('Coming soon screen (F41 pattern)', () => {
  it('shows the feature with its saved Notify me and saves a change', async () => {
    mockParams = { key: 'setup_projects' };
    await wrap(<SoonScreen />);
    expect(await screen.findByText('Setup projects with quotes')).toBeTruthy();
    expect(loadNotifyMe).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('soon-setup_projects-notify')).toBeChecked());
    await fireEvent.press(screen.getByTestId('soon-setup_projects-notify'));
    expect(setNotifyMe).toHaveBeenCalledWith('setup_projects', false);
  });

  it('turns the switch back and says so when saving fails', async () => {
    mockParams = { key: 'crop_doctor' };
    (loadNotifyMe as jest.Mock).mockResolvedValueOnce([]);
    (setNotifyMe as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await wrap(<SoonScreen />);
    await fireEvent.press(await screen.findByTestId('soon-crop_doctor-notify'));
    expect(await screen.findByTestId('soon-failed')).toBeTruthy();
    expect(screen.getByTestId('soon-crop_doctor-notify')).not.toBeChecked();
  });
});

describe('F36 Profile', () => {
  it('shows details, the Me Coming soon entries and opens them', async () => {
    await wrap(<ProfileScreen />);
    expect(await screen.findByText('Village: Rampur')).toBeTruthy();
    expect(screen.getByTestId('profile-channels')).toHaveTextContent('Alerts on: App');
    // Coming soon sits behind one row each; tapping it opens the grouped sheet.
    expect(screen.getByTestId('soon-row-me')).toHaveTextContent(/6 features on the way/);
    await fireEvent.press(screen.getByTestId('soon-row-me'));
    for (const k of ['add_policy', 'nominate', 'more_languages', 'certification', 'agent_mode', 'partner_app']) {
      expect(screen.getByTestId(`soon-tile-${k}`)).toBeTruthy();
    }
    await fireEvent.press(screen.getByTestId('soon-tile-nominate'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/soon/[key]', params: { key: 'nominate' } });
    await fireEvent.press(screen.getByTestId('profile-privacy'));
    expect(router.push).toHaveBeenCalledWith('/privacy');
  });

  it('Edit my details saves name, village and language', async () => {
    await wrap(<ProfileEditScreen />);
    await fireEvent.changeText(await screen.findByTestId('edit-name'), 'Ramesh Yadav');
    await fireEvent.press(screen.getByTestId('edit-lang-hi'));
    await fireEvent.press(screen.getByTestId('edit-save'));
    expect(saveDetails).toHaveBeenCalledWith('f1', { name: 'Ramesh Yadav', villageName: 'Rampur', language: 'hi' });
    expect(router.back).toHaveBeenCalled();
  });

  it('U6: a picked village saves with its district and codes', async () => {
    jest.requireActual('@/features/places/pick').setPicked('profile', {
      stateLgd: '6',
      stateId: 'HR',
      districtLgd: '6101',
      districtId: 'hr-karnal',
      districtName: 'Karnal',
      villageLgd: '6101002',
      villageName: 'Gharaunda',
      subDistrictLgd: '61012',
    });
    await wrap(<ProfileEditScreen />);
    expect(await screen.findByTestId('edit-place')).toHaveTextContent(/Gharaunda, Karnal/);
    await fireEvent.press(screen.getByTestId('edit-save'));
    expect(saveDetails).toHaveBeenCalledWith('f1', {
      name: expect.any(String),
      villageName: 'Gharaunda',
      language: expect.any(String),
      place: { stateId: 'HR', districtId: 'hr-karnal', villageId: '6101002', subDistrictLgd: '61012' },
    });
  });
});

describe('F37 My data and privacy', () => {
  it('a switch writes a new consent with the purposes now on', async () => {
    await wrap(<PrivacyScreen />);
    await fireEvent.press(await screen.findByTestId('privacy-whatsapp_alerts'));
    await waitFor(() => expect(setPurposes).toHaveBeenCalledWith('f1', ['whatsapp_alerts'], 'en', ['app']));
    expect(screen.getByTestId('privacy-whatsapp_alerts')).toBeChecked();
  });

  it('Download / Delete / Complaint open the privacy request form', async () => {
    await wrap(<PrivacyScreen />);
    // Hold to confirm; screen readers get a plain double-tap.
    await fireEvent(await screen.findByTestId('privacy-delete'), 'accessibilityTap');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/message', params: { type: 'privacy_erasure' } });
    await fireEvent.press(screen.getByTestId('privacy-download'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/message', params: { type: 'privacy_access' } });
    await fireEvent.press(screen.getByTestId('privacy-complaint'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/message', params: { type: 'privacy_grievance' } });
  });
});

describe('Privacy requests and Contact us (email route)', () => {
  it('Delete my account sends a privacy_erasure request at the first plot', async () => {
    mockParams = { type: 'privacy_erasure' };
    await wrap(<MessageScreen />);
    await waitFor(() => expect(screen.getByTestId('message-phone').props.value).toBe('9876543210'));
    await waitFor(() => expect(loadPlots).toHaveBeenCalled());
    await fireEvent.press(screen.getByTestId('message-send'));
    await screen.findByTestId('message-done');
    const data = (sendRequest as jest.Mock).mock.calls[0][2];
    expect(data).toMatchObject({ type: 'privacy_erasure', farmerId: 'f1', plotId: 'p1', callPhone: '+919876543210', location: { lat: 25.71235, lng: 84.11235, accuracyM: 0 } });
  });

  it('Contact us needs a message', async () => {
    mockParams = { type: 'contact' };
    await wrap(<MessageScreen />);
    await waitFor(() => expect(loadPlots).toHaveBeenCalled());
    await fireEvent.press(screen.getByTestId('message-send'));
    expect(screen.getByText('Please write a few words.')).toBeTruthy();
    expect(sendRequest).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('message-details'), 'When does the drip team come?');
    await fireEvent.press(screen.getByTestId('message-send'));
    await screen.findByTestId('message-done');
    expect((sendRequest as jest.Mock).mock.calls[0][2]).toMatchObject({ type: 'contact', details: 'When does the drip team come?' });
  });

  it('without a marked field it asks to mark land first', async () => {
    mockParams = { type: 'privacy_access' };
    (loadPlots as jest.Mock).mockResolvedValueOnce([]);
    await wrap(<MessageScreen />);
    await waitFor(() => expect(loadPlots).toHaveBeenCalled());
    await fireEvent.press(screen.getByTestId('message-send'));
    expect(await screen.findByTestId('message-error')).toHaveTextContent(/Mark your land/);
  });
});
