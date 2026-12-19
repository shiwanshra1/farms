import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import LandScreen from '../land/index';
import NewLandScreen from '../land/new';
import BrowseLandScreen from '../land/browse';
import { I18nProvider } from '@/i18n/context';
import { answerInterest, browseLand, LandCallError, loadLandContact, loadMyLand, saveLand, sendInterest } from '@/features/land/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{ useEffect: (cb: () => void, deps: unknown[]) => void }>('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-f1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [
    { id: 'p1', name: 'North field', boundary: [{ lat: 25.7, lng: 84.1 }, { lat: 25.71, lng: 84.1 }, { lat: 25.71, lng: 84.11 }], centroid: { lat: 25.705, lng: 84.105 }, h3Cell: '87283472bffffff', areaAcres: 2.345, soilType: 'loamy', waterSources: ['tubewell'] },
  ]),
}));
jest.mock('@/features/land/api', () => {
  class LandCallError extends Error {
    code: string;
    constructor(_status: number, code: string) {
      super(code);
      this.code = code;
    }
  }
  return {
    LandCallError,
    saveLand: jest.fn(async () => 'L1'),
    withdrawLand: jest.fn(async () => ({ status: 'withdrawn' })),
    browseLand: jest.fn(async () => []),
    sendInterest: jest.fn(async () => ({ id: 'I1' })),
    answerInterest: jest.fn(async () => ({ status: 'accepted' })),
    loadMyLand: jest.fn(async () => ({ listings: [], received: [], sent: [] })),
    loadLandContact: jest.fn(async () => null),
    loadMeForLand: jest.fn(async () => ({ farmerId: 'f1', name: 'Asha Devi', phone: '+919800000002', villageId: '111111', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP' })),
  };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const pub = (p: Record<string, unknown> = {}) => ({ id: 'L9', kind: 'sell', areaAcres: 3, priceRs: 1500000, priceUnit: 'per_acre', waterSources: ['canal'], roadAccess: true, villageName: 'Sonpur', districtId: 'up-ballia', stateId: 'UP', pin: { lat: 25.7, lng: 84.1 }, verified: true, ...p });
const interest = (p: Record<string, unknown> = {}) => ({ id: 'I1', listingId: 'L1', ownerFarmerId: 'f1', interestedUid: 'u-f2', kind: 'buy', message: 'Can I see it Sunday?', status: 'sent', ...p });

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
});

describe('A33 land: sell, lease, browse and interests', () => {
  it('sell: pick a field, price and owner; saved as pending with the field boundary and no village pin', async () => {
    mockParams = { kind: 'sell' };
    await wrap(<NewLandScreen />);
    await fireEvent.press(await screen.findByTestId('land-plot-p1'));
    await fireEvent.press(screen.getByTestId('land-save'));
    expect(await screen.findByTestId('land-error')).toHaveTextContent('Enter the price in whole rupees.');
    await fireEvent.changeText(screen.getByTestId('land-price'), '15,00,000');
    await fireEvent.changeText(screen.getByTestId('land-owner'), 'Ram Kumar');
    await fireEvent.press(screen.getByTestId('land-save'));
    expect(await screen.findByTestId('land-error')).toHaveTextContent('Choose owner or allowed by the owner.');
    await fireEvent.press(screen.getByTestId('land-declare-owner'));
    await fireEvent.press(screen.getByTestId('land-road-yes'));
    await fireEvent.press(screen.getByTestId('land-save'));
    await waitFor(() =>
      expect(saveLand).toHaveBeenCalledWith(
        expect.objectContaining({ ownerFarmerId: 'f1', kind: 'sell', areaAcres: 2.35, priceRs: 1500000, priceUnit: 'per_acre', villageId: '111111', districtId: 'up-ballia', ownerNameOnRecord: 'Ram Kumar', ownerDeclaration: 'owner', roadAccess: true, soilType: 'loamy', waterSources: ['tubewell'], status: 'pending_verification' }),
      ),
    );
    expect(jest.mocked(saveLand).mock.calls[0]![0]).not.toHaveProperty('leaseYears');
    expect(await screen.findByTestId('land-saved')).toBeTruthy();
  });

  it('lease out: per acre a year with years; bad years refused', async () => {
    mockParams = { kind: 'lease_out' };
    await wrap(<NewLandScreen />);
    await fireEvent.press(await screen.findByTestId('land-plot-p1'));
    await fireEvent.changeText(screen.getByTestId('land-price'), '20000');
    await fireEvent.changeText(screen.getByTestId('land-years'), '0');
    await fireEvent.changeText(screen.getByTestId('land-owner'), 'Ram');
    await fireEvent.press(screen.getByTestId('land-declare-authorised'));
    await fireEvent.press(screen.getByTestId('land-save'));
    expect(await screen.findByTestId('land-error')).toHaveTextContent('Enter the years (1 to 99).');
    await fireEvent.changeText(screen.getByTestId('land-years'), '3');
    await fireEvent.press(screen.getByTestId('land-save'));
    await waitFor(() => expect(saveLand).toHaveBeenCalledWith(expect.objectContaining({ kind: 'lease_out', priceUnit: 'per_acre_year', leaseYears: 3, ownerDeclaration: 'authorised' })));
    expect(screen.queryByTestId('land-unit-total')).toBeNull();
  });

  it('browse: my district, public fields; I am interested sends my name and phone; already asked is said', async () => {
    jest.mocked(browseLand).mockResolvedValue([pub()] as never);
    await wrap(<BrowseLandScreen />);
    expect(await screen.findByTestId('land-item-L9')).toHaveTextContent(/₹15,00,000 per acre/);
    expect(browseLand).toHaveBeenCalledWith('up-ballia', undefined);
    await fireEvent.press(screen.getByTestId('land-item-L9-interest'));
    await fireEvent.changeText(screen.getByTestId('land-item-L9-message'), 'Sunday?');
    await fireEvent.press(screen.getByTestId('land-item-L9-send'));
    await waitFor(() => expect(sendInterest).toHaveBeenCalledWith('L9', { kind: 'buy', message: 'Sunday?', name: 'Asha Devi', phone: '+919800000002' }));
    expect(await screen.findByTestId('land-item-L9-note')).toHaveTextContent(/Sent/);
    jest.mocked(sendInterest).mockRejectedValueOnce(new LandCallError(409, 'already'));
    await fireEvent.press(screen.getByTestId('land-item-L9-interest'));
    await fireEvent.press(screen.getByTestId('land-item-L9-send'));
    await waitFor(() => expect(screen.getByTestId('land-item-L9-note')).toHaveTextContent(/already asked/));
    await fireEvent.press(screen.getByTestId('land-filter-lease_out'));
    await waitFor(() => expect(browseLand).toHaveBeenLastCalledWith('up-ballia', 'lease_out'));
  });

  it('hub: listing status, accept a request, then the call button', async () => {
    jest.mocked(loadMyLand).mockResolvedValue({ listings: [{ id: 'L1', kind: 'sell', status: 'pending_verification', areaAcres: 2, priceRs: 1500000, priceUnit: 'per_acre' }], received: [interest()], sent: [] } as never);
    await wrap(<LandScreen />);
    expect(await screen.findByTestId('land-listing-L1')).toHaveTextContent(/Being checked/);
    await fireEvent.press(screen.getByTestId('land-accept-I1'));
    await waitFor(() => expect(answerInterest).toHaveBeenCalledWith('I1', true));
  });

  it('hub: an accepted request I sent shows the owner and the boundary note', async () => {
    jest.mocked(loadMyLand).mockResolvedValue({ listings: [], received: [], sent: [interest({ id: 'I2', ownerFarmerId: 'f9', interestedUid: 'u-f1', status: 'accepted' })] } as never);
    jest.mocked(loadLandContact).mockResolvedValue({ ownerName: 'Ram', ownerPhone: '+919811111111', interestedName: 'Asha', interestedPhone: '+919800000002', boundary: [{ lat: 1, lng: 1 }, { lat: 1, lng: 2 }, { lat: 2, lng: 2 }] } as never);
    await wrap(<LandScreen />);
    expect(await screen.findByTestId('land-call-I2')).toHaveTextContent(/Call Ram/);
    expect(screen.getByTestId('land-sent-I2')).toHaveTextContent(/3 corners/);
    await fireEvent.press(screen.getByTestId('land-browse'));
    expect(router.push).toHaveBeenCalledWith('/land/browse');
  });
});
