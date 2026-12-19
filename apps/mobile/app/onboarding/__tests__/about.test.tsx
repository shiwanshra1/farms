import { fireEvent, render, screen } from '@testing-library/react-native';
import { districts } from '@anvaddya/content';
import { router as mockRouter } from 'expo-router';
import AboutScreen from '../about';
import { I18nProvider } from '@/i18n/context';
import { saveFarmer } from '@/features/profile/api';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/features/auth/session', () => ({
  useSession: () => ({ status: 'signedIn', user: { uid: 'u1', email: 'ram@example.test', displayName: 'Ram Singh' } }),
}));
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => ({
  loadContent: jest.fn(async () => ({ bundle: { districts: jest.requireActual('@anvaddya/content').districts }, from: 'cache' })),
}));
jest.mock('@/features/profile/api', () => ({ saveFarmer: jest.fn(async () => undefined) }));

async function open() {
  await render(
    <I18nProvider initial="en">
      <AboutScreen />
    </I18nProvider>,
  );
  await screen.findByTestId('about');
}

async function fillAllButAge() {
  await fireEvent.press(screen.getByTestId('state-UP'));
  await fireEvent.press(screen.getByTestId('district-up-ballia'));
  await fireEvent.changeText(screen.getByTestId('about-village'), 'Sikandarpur');
}

beforeEach(() => jest.clearAllMocks());

describe('F04 About you screen', () => {
  it('prefills the name from the Google account and shows launch states only', async () => {
    await open();
    expect(screen.getByTestId('about-name').props.value).toBe('Ram Singh');
    expect(screen.getByTestId('state-UP')).toBeTruthy();
    // C12a: the wave 1 pilot districts of MP and Rajasthan have content now.
    expect(screen.getByTestId('state-MP')).toBeTruthy();
    expect(screen.getByTestId('state-RJ')).toBeTruthy();
    expect(screen.getByTestId('state-PB')).toBeTruthy();
    expect(screen.queryByTestId('state-TG')).toBeNull();
    expect(districts).toHaveLength(29);
  });

  it('under 18 cannot go on: nothing is saved', async () => {
    await open();
    await fillAllButAge();
    await fireEvent.press(screen.getByTestId('about-next'));
    expect(screen.getByTestId('about-adult-needed')).toBeTruthy();
    expect(saveFarmer).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('saves the farmer with state and district IDs, then goes on', async () => {
    await open();
    await fillAllButAge();
    await fireEvent.press(screen.getByTestId('about-adult'));
    expect(screen.getByTestId('about-adult')).toBeChecked();
    await fireEvent.press(screen.getByTestId('about-next'));
    expect(saveFarmer).toHaveBeenCalledWith(
      'f1',
      expect.objectContaining({ stateId: 'UP', districtId: 'up-ballia', villageName: 'Sikandarpur', isAdultConfirmed: true }),
    );
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('U6: a village picked in the place search fills state, district and village codes', async () => {
    jest.requireActual('@/features/places/pick').setPicked('about', {
      stateLgd: '9',
      stateId: 'UP',
      districtLgd: '9103',
      districtId: '9103',
      districtName: 'Mau',
      villageLgd: '9103001',
      villageName: 'Ghosi',
      subDistrictLgd: '91031',
    });
    await open();
    expect(screen.getByTestId('about-place')).toHaveTextContent(/Ghosi, Mau/);
    await fireEvent.press(screen.getByTestId('about-adult'));
    await fireEvent.press(screen.getByTestId('about-next'));
    expect(saveFarmer).toHaveBeenCalledWith(
      'f1',
      expect.objectContaining({ stateId: 'UP', districtId: '9103', villageName: 'Ghosi', villageId: '9103001', subDistrictLgd: '91031' }),
    );
  });

  it('U6: "Find my village" opens the place search', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('about-find-village'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/places/search', params: { purpose: 'about' } });
  });

  it('changing the state clears the district', async () => {
    await open();
    await fillAllButAge();
    await fireEvent.press(screen.getByTestId('state-HR'));
    expect(screen.queryByTestId('district-up-ballia')).toBeNull();
    expect(screen.getByTestId('district-hr-karnal')).not.toBeChecked();
  });
});
