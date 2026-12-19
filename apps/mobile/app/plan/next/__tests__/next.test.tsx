import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import NextSeasonScreen from '../[plotId]';
import { I18nProvider } from '@/i18n/context';
import { nextSeasonView } from '@/features/plan/next';

const reason = (en: string) => ({ hi: en, en });
const mockBundle = {
  crops: [
    { id: 'wheat', family: 'cereal', name: { hi: 'गेहूँ', en: 'Wheat' } },
    { id: 'paddy', family: 'cereal', name: { hi: 'धान', en: 'Paddy' } },
    { id: 'moong', family: 'pulse', name: { hi: 'मूँग', en: 'Moong' } },
    { id: 'mustard', family: 'oilseed', name: { hi: 'सरसों', en: 'Mustard' } },
  ],
  variants: [
    { cropId: 'paddy', season: 'zaid', agroRegionId: 'r1' },
    { cropId: 'moong', season: 'zaid', agroRegionId: 'r1' },
    { cropId: 'mustard', season: 'zaid', agroRegionId: 'r1' },
    { cropId: 'mustard', season: 'rabi', agroRegionId: 'r1' },
    { cropId: 'wheat', season: 'rabi', agroRegionId: 'r1' },
    { cropId: 'moong', season: 'zaid', agroRegionId: 'other' },
  ],
  rotations: [
    { id: 'cereal-then-pulse', after: { family: 'cereal' }, next: [{ family: 'pulse' }], kind: 'prefer', bonus: 0.3, reason: reason('A pulse puts nitrogen back.') },
    { id: 'cereal-then-oilseed', after: { family: 'cereal' }, next: [{ family: 'oilseed' }], kind: 'prefer', bonus: 0.15, reason: reason('Breaks the pest cycle.') },
    { id: 'cereal-twice', after: { family: 'cereal' }, next: [{ family: 'cereal' }], kind: 'avoid', bonus: -0.2, reason: reason('Same pests again.') },
  ],
};

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => ({ plotId: 'p1' }) }));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => ({ loadContent: jest.fn(async () => ({ bundle: mockBundle })) }));
jest.mock('@/features/plan/plan', () => ({ istToday: () => '2026-12-19' }));
jest.mock('@/features/plots/api', () => ({
  loadPlotCached: jest.fn(async () => ({ id: 'p1', name: 'North field', agroRegionId: 'r1' })),
  harvestedPlans: jest.fn(async () => [{ cropId: 'wheat', sowDate: '2026-11-10' }]),
  loadHistory: jest.fn(async () => [{ cropId: 'paddy', season: 'kharif', year: 2025 }]),
}));

describe('A25 Plan next season', () => {
  it('view: after a harvested wheat plan, legume then oilseed first; region and season filter the crops', () => {
    const v = nextSeasonView(mockBundle as never, 'r1', [{ cropId: 'wheat', sowDate: '2026-11-10' }], [{ cropId: 'paddy', season: 'kharif', year: 2025 }], '2026-12-19');
    expect(v).toMatchObject({ lastCropId: 'wheat', season: 'zaid', year: 2027, sowDate: '2027-03-01' });
    expect(v.picks.map((p) => p.cropId)).toEqual(['moong', 'mustard', 'paddy']);
    // No harvested plan: the farmer's history is used.
    expect(nextSeasonView(mockBundle as never, 'r1', [], [{ cropId: 'paddy', season: 'kharif', year: 2025 }], '2026-12-19').lastCropId).toBe('paddy');
    expect(nextSeasonView(mockBundle as never, 'r1', [], [], '2026-12-19').lastCropId).toBeNull();
  });

  it('screen: shortlist with soil reasons; picking a crop opens the plan flow with plot, season and crop filled in', async () => {
    await render(
      <I18nProvider initial="en">
        <NextSeasonScreen />
      </I18nProvider>,
    );
    await screen.findByTestId('next');
    expect(screen.getByTestId('next-season')).toHaveTextContent('Zaid 2027 · Season starts 2027-03-01');
    expect(screen.getByTestId('next-last')).toHaveTextContent('Last crop here: Wheat');
    expect(screen.getByTestId('next-pick-moong')).toHaveTextContent(/1\. Moong.*Good after Wheat.*A pulse puts nitrogen back\./);
    expect(screen.getByTestId('next-pick-paddy')).toHaveTextContent(/Better not after Wheat.*Same pests again\./);
    await fireEvent.press(screen.getByTestId('next-plan-moong'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/plan/[plotId]', params: { plotId: 'p1', sow: '2027-03-01', named: 'moong' } });
    await fireEvent.press(screen.getByTestId('next-suggest'));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/plan/[plotId]', params: { plotId: 'p1', sow: '2027-03-01' } });
  });
});
