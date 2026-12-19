import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import SetupScreen from '../setup/index';
import NewSetupScreen from '../setup/new/[kind]';
import SetupProjectScreen from '../setup/project/[id]';
import { I18nProvider } from '@/i18n/context';
import { answerQuote, loadMyProjects, requestSurvey, useProject } from '@/features/setup/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-f1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/profile/api', () => ({ farmerPlace: jest.fn(async () => ({ stateId: 'UP', districtId: 'up-ballia', zoneId: 'z1' })) }));
jest.mock('@/features/plots/api', () => ({ loadPlots: jest.fn(async () => [{ id: 'p1', name: 'North field', centroid: { lat: 25.7, lng: 84.1 }, areaAcres: 2 }]) }));
jest.mock('@/features/plan/plan', () => ({ istToday: () => '2026-12-19' }));
jest.mock('@/features/content/api', () => {
  const L = (s: string) => ({ hi: s, en: s });
  return {
    loadContent: jest.fn(async () => ({
      bundle: {
        setup: [
          { kind: 'poultry', title: L('Poultry unit'), what: L('A shed and birds.'), costRs: { min: 100000, max: 300000 }, unit: L('per 500 birds') },
          { kind: 'drip', title: L('Drip irrigation'), what: L('Water at the roots.'), costRs: { min: 50000, max: 90000 }, unit: L('per acre'), subsidyHint: L('PMKSY may pay part.') },
          { kind: 'pool', title: L('Pool'), what: L('x'), costRs: { min: 1, max: 2 }, unit: L('x') },
        ],
      },
    })),
  };
});
jest.mock('@/features/setup/api', () => ({
  requestSurvey: jest.fn(async () => 'sp1'),
  loadMyProjects: jest.fn(async () => []),
  useProject: jest.fn(),
  answerQuote: jest.fn(async () => undefined),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const quote = { lines: [{ item: 'Drip kit', qty: 2, unitRs: 30000, subsidyRs: 20000 }, { item: 'Labour', qty: 1, unitRs: 5000 }], totalRs: 65000, subsidyRs: 20000, validTill: '2027-01-15', status: 'sent' as const };
const project = (patch: Record<string, unknown> = {}) => ({ id: 'sp1', farmerId: 'f1', zoneId: 'z1', kind: 'drip', stage: 'survey', payments: [], ...patch });

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
});

describe('A29 setup catalogue and project', () => {
  it('catalogue: known kinds in app order with cost, subsidy hint and Ask for a survey; my projects flag a ready quote', async () => {
    jest.mocked(loadMyProjects).mockResolvedValueOnce([{ id: 'sp9', kind: 'drip', stage: 'quote', quoteStatus: 'sent' }]);
    await wrap(<SetupScreen />);
    expect(await screen.findByTestId('setup-item-drip')).toBeTruthy();
    expect(screen.getByTestId('setup-cost-drip')).toHaveTextContent('Usually ₹50,000 – ₹90,000 per acre');
    expect(screen.getByText('PMKSY may pay part.')).toBeTruthy();
    expect(screen.queryByTestId('setup-item-pool')).toBeNull();
    expect(await screen.findByTestId('setup-project-sp9')).toHaveTextContent(/Drip irrigation · Quote ready/);
    await fireEvent.press(screen.getByTestId('setup-ask-poultry'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/setup/new/[kind]', params: { kind: 'poultry' } });
  });

  it('ask for a survey: field, up to 3 days and a note make one doc, then the project opens', async () => {
    mockParams = { kind: 'drip' };
    await wrap(<NewSetupScreen />);
    await fireEvent.press(await screen.findByTestId('setup-plot-p1'));
    await fireEvent.press(screen.getByTestId('setup-date-2026-12-21'));
    await fireEvent.press(screen.getByTestId('setup-date-2026-12-22'));
    await fireEvent.changeText(screen.getByTestId('setup-notes'), 'Two acres of vegetables');
    await fireEvent.press(screen.getByTestId('setup-send'));
    await waitFor(() => expect(requestSurvey).toHaveBeenCalledTimes(1));
    expect(requestSurvey).toHaveBeenCalledWith({ farmerId: 'f1', zoneId: 'z1', kind: 'drip', plotId: 'p1', stage: 'survey', preferredDates: ['2026-12-21', '2026-12-22'], notes: 'Two acres of vegetables', payments: [], schemaVersion: 1 });
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/setup/project/[id]', params: { id: 'sp1' } });
  });

  it('project before a quote: the stage and a note that the quote comes later', async () => {
    mockParams = { id: 'sp1' };
    jest.mocked(useProject).mockReturnValue({ project: project() as never, loading: false });
    await wrap(<SetupProjectScreen />);
    expect(screen.getByTestId('setup-stage-word')).toHaveTextContent('Now: Survey');
    expect(screen.getByText('Your quote will show here after the survey and design.')).toBeTruthy();
    expect(screen.queryByTestId('setup-accept')).toBeNull();
  });

  it('quote written by the console: lines with subsidy, you pay total − subsidy; Accept is one write', async () => {
    mockParams = { id: 'sp1' };
    jest.mocked(useProject).mockReturnValue({ project: project({ stage: 'quote', quote, nextStep: { hi: 'x', en: 'Check the quote' } }) as never, loading: false });
    await wrap(<SetupProjectScreen />);
    expect(screen.getByTestId('setup-line-0')).toHaveTextContent(/Drip kit.*2 × ₹30,000 = ₹60,000.*Subsidy −₹20,000/);
    expect(screen.getByTestId('setup-total')).toHaveTextContent(/₹65,000/);
    expect(screen.getByTestId('setup-pay')).toHaveTextContent('You pay: ₹45,000');
    expect(screen.getByTestId('setup-next')).toHaveTextContent(/Check the quote/);
    await fireEvent.press(screen.getByTestId('setup-accept'));
    expect(answerQuote).toHaveBeenCalledTimes(1);
    expect(answerQuote).toHaveBeenCalledWith('sp1', quote, 'accepted');
  });

  it('accepted quote: no buttons, payments so far, Ask a question opens a request of that kind', async () => {
    mockParams = { id: 'sp1' };
    jest.mocked(useProject).mockReturnValue({ project: project({ stage: 'build', quote: { ...quote, status: 'accepted' }, payments: [{ amountRs: 10000, at: new Date(), method: 'upi', confirmedBy: 'staff' }] }) as never, loading: false });
    await wrap(<SetupProjectScreen />);
    expect(screen.getByTestId('setup-quote-status')).toHaveTextContent(/Quote accepted/);
    expect(screen.queryByTestId('setup-accept')).toBeNull();
    expect(screen.getByTestId('setup-paid')).toHaveTextContent('Paid so far: ₹10,000');
    await fireEvent.press(screen.getByTestId('setup-ask'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'drip' } });
  });
});
