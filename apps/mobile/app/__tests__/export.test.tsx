import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import ExportScreen from '../export/index';
import ExportProductScreen from '../export/[id]';
import { I18nProvider } from '@/i18n/context';
import { loadFieldInputs } from '@/features/exports/api';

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
jest.mock('@/features/exports/api', () => ({ loadFieldInputs: jest.fn(async () => []) }));
jest.mock('@/features/content/api', () => {
  const { readFileSync } = jest.requireActual<{ readFileSync: (p: string, e: string) => string }>('fs');
  const load = (f: string) => JSON.parse(readFileSync(`${__dirname}/../../../../packages/content/data/${f}`, 'utf8'));
  const L = (s: string) => ({ en: s, hi: s });
  return {
    loadContent: jest.fn(async () => ({
      bundle: {
        crops: load('crops.json'),
        variants: load('variants.json'),
        exports: {
          suitThreshold: 0.3,
          products: [
            { id: 'onion', cropId: 'onion', name: L('Fresh onion'), hsCode: '0703', importers: ['Bangladesh', 'UAE'], valueTrend: [{ year: 2025, usdMn: 450 }], benchmarks: [{ kind: 'residue', text: L('Within MRL.') }, { kind: 'packaging', text: L('Mesh bags.') }], deals: [L('A new deal.')], states: ['MH'] },
            { id: 'grapes', cropId: 'grapes', name: L('Fresh grapes'), hsCode: '0806', importers: [], valueTrend: [], benchmarks: [], states: [] },
          ],
        },
      },
    })),
  };
});

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const field = { plot: { agroRegionId: 'middle-gangetic-up', districtId: 'up-ballia', soilType: 'loamy', waterSources: ['canal'] }, targetSowDate: '2026-11-10', history: [] };

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
});

describe('A32 export section', () => {
  it('"Your land suits this" only for a crop that scores at the content threshold on my fields', async () => {
    jest.mocked(loadFieldInputs).mockResolvedValue([field as never]);
    await wrap(<ExportScreen />);
    await waitFor(() => expect(loadFieldInputs).toHaveBeenCalledWith('f1'));
    expect(await screen.findByTestId('export-onion-suits')).toHaveTextContent(/Your land suits this/);
    // Grapes have no variant in the field's region: no badge.
    expect(screen.queryByTestId('export-grapes-suits')).toBeNull();
    expect(screen.getByTestId('export-onion')).toHaveTextContent(/HS code 0703.*Main buyers: Bangladesh, UAE/s);
  });

  it('no plan inputs: no badge; Talk to our team = export_help request', async () => {
    jest.mocked(loadFieldInputs).mockResolvedValue([]);
    await wrap(<ExportScreen />);
    expect(await screen.findByTestId('export-onion')).toBeTruthy();
    expect(screen.queryByTestId('export-onion-suits')).toBeNull();
    await fireEvent.press(screen.getByTestId('export-help'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'export_help' } });
    await fireEvent.press(screen.getByTestId('export-onion-open'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/export/[id]', params: { id: 'onion' } });
  });

  it('product page: the benchmark checklist, buyers, trend, deals and states; export_help', async () => {
    mockParams = { id: 'onion' };
    await wrap(<ExportProductScreen />);
    expect(await screen.findByTestId('export-checklist')).toHaveTextContent(/Residue limits.*Within MRL\..*Packaging.*Mesh bags\./s);
    expect(screen.getByTestId('export-importers')).toHaveTextContent(/Bangladesh, UAE/);
    expect(screen.getByTestId('export-trend')).toHaveTextContent(/2025: 450/);
    expect(screen.getByTestId('export-deals')).toHaveTextContent(/A new deal\./);
    expect(screen.getByText('Main supplying states: MH')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('export-product-help'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'export_help' } });
  });

  it('an unknown product shows the empty state', async () => {
    mockParams = { id: 'nope' };
    await wrap(<ExportProductScreen />);
    expect(await screen.findByTestId('export-product-missing')).toBeTruthy();
  });
});
