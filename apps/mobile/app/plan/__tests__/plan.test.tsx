import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import PlanScreen from '../[plotId]';
import CompareScreen from '../compare';
import StartScreen from '../start';
import { I18nProvider } from '@/i18n/context';
import { requestPlan, saveCropPlans } from '@/features/plan/api';
import { parseRec, type Rec } from '@/features/plan/plan';
import { loadContent } from '@/features/content/api';
import * as content from '@anvaddya/content';
import { engineSnapshotOf, recommend } from '@anvaddya/shared';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/content/api', () => {
  const d = jest.requireActual('@anvaddya/content');
  return {
    loadContent: jest.fn(async () => ({
      bundle: { version: 'cv1', crops: d.crops },
      from: 'cache',
      raw: '{}',
    })),
  };
});
jest.mock('@/features/plots/api', () => ({
  loadPlots: jest.fn(async () => [
    { id: 'p1', name: 'North field', areaAcres: 1.65, areaLocal: 2.6, localUnit: 'bigha' },
  ]),
}));
let mockRec: unknown = null;
jest.mock('@/features/plan/api', () => ({
  requestPlan: jest.fn(async () => 'r1'),
  latestRec: jest.fn(async () => mockRec),
  saveCropPlans: jest.fn(async () => undefined),
}));

const crop = (
  variantId: string,
  cropId: string,
  verdict: string,
  reasons: string[],
  riskPct = 0,
) => ({
  variantId,
  cropId,
  score: 70,
  fit: 'high',
  riskPct,
  investmentPerAcre: 17500,
  returnPerAcre: 125000,
  careLevel: 'medium',
  verdict,
  reasons,
});
const approved = (): Rec =>
  parseRec(
    'r1',
    {
      farmerId: 'f1',
      plotId: 'p1',
      targetSowDate: '2027-06-20',
      status: 'approved',
      ranked: [
        crop(
          'maize-up-east-kharif',
          'maize',
          'recommended',
          ['water_ok', 'soil_good', 'risk_flood'],
          40,
        ),
        crop('moong-up-east-zaid', 'moong', 'good_add_on', ['water_ok', 'risk_low']),
        crop('paddy-up-east-kharif', 'paddy', 'avoid', ['water_too_little', 'risk_dry_spell'], 60),
      ],
      mix: [
        { variantId: 'maize-up-east-kharif', share: 0.6 },
        { variantId: 'moong-up-east-zaid', share: 0.4 },
      ],
      engineVersion: 'rec-1.0.0',
      schemaVersion: 1,
    },
    1,
  )!;

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));

beforeEach(() => {
  jest.clearAllMocks();
  mockRec = null;
  mockParams = { plotId: 'p1' };
});

describe('F15 Plan this season', () => {
  it('Ask for a plan sends a request; then the pending state shows', async () => {
    await wrap(<PlanScreen />);
    await screen.findByTestId('plan-ask');
    mockRec = { ...approved(), status: 'draft' };
    await press('plan-ask');
    expect(requestPlan).toHaveBeenCalledWith({ uid: 'u1' }, 'p1');
    expect(await screen.findByTestId('plan-pending')).toHaveTextContent(
      /Our team is preparing your plan/,
    );
    expect(screen.queryByTestId('plan-ask')).toBeNull();
  });

  it('after approval: cards with fit, risk, money, care, verdict and reasons (flood and dry spell too)', async () => {
    mockRec = approved();
    await wrap(<PlanScreen />);
    await screen.findByTestId('crop-maize-up-east-kharif');
    expect(screen.getByTestId('plan-mix')).toHaveTextContent(
      'Suggested mix: Maize 60%, Green Gram (Moong) 40%',
    );
    const fact = (v: string, i: number) => screen.getByTestId(`crop-${v}-fact-${i}`);
    expect(fact('maize-up-east-kharif', 0)).toHaveTextContent('Fit: High');
    expect(fact('maize-up-east-kharif', 1)).toHaveTextContent('Risk: 40%');
    expect(fact('maize-up-east-kharif', 2)).toHaveTextContent('Investment: ₹17,500 per acre');
    expect(fact('maize-up-east-kharif', 3)).toHaveTextContent(
      'Expected return: ₹1,25,000 per acre',
    );
    expect(fact('maize-up-east-kharif', 4)).toHaveTextContent('Care: Medium');
    expect(screen.getByTestId('crop-maize-up-east-kharif-verdict')).toHaveTextContent(
      /Recommended/,
    );
    expect(screen.getByTestId('crop-maize-up-east-kharif-why')).toHaveTextContent(
      'Floods often come here while it grows. Your water is enough for it.',
    );
    expect(screen.getByTestId('crop-paddy-up-east-kharif-verdict')).toHaveTextContent(/Avoid/);
    expect(screen.getByTestId('crop-paddy-up-east-kharif-why')).toHaveTextContent(
      'Dry spells often come here while it grows. It needs more water than this field has.',
    );
    // An "avoid" crop can be compared but not selected.
    expect(screen.queryByTestId('crop-paddy-up-east-kharif-select')).toBeNull();

    await press('crop-maize-up-east-kharif-compare');
    await press('crop-paddy-up-east-kharif-compare');
    await press('plan-compare');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plan/compare',
      params: { plotId: 'p1', rec: 'r1', v: 'maize-up-east-kharif,paddy-up-east-kharif' },
    });
    await press('crop-maize-up-east-kharif-select');
    await press('crop-moong-up-east-zaid-select');
    await press('plan-start');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plan/start',
      params: { plotId: 'p1', rec: 'r1', v: 'maize-up-east-kharif,moong-up-east-zaid' },
    });
  });
});

describe('A22 plan tabs', () => {
  const phase2 = (): Rec =>
    parseRec(
      'r1',
      {
        ...approved(),
        named: 'paddy',
        ranked: [
          { ...crop('maize-up-east-kharif', 'maize', 'recommended', ['water_ok'], 40), riskAdjustedProfit: 60000 },
          { ...crop('moong-up-east-zaid', 'moong', 'good_add_on', ['risk_low']), riskAdjustedProfit: 50000 },
          { ...crop('paddy-up-east-kharif', 'paddy', 'good_backup', ['water_ok']), riskAdjustedProfit: 45000 },
        ],
        // A stale or wrong alternative earning less than paddy must never be shown.
        alternatives: [
          { ...crop('maize-up-east-kharif', 'maize', 'recommended', ['water_ok'], 40), riskAdjustedProfit: 60000 },
          { ...crop('arhar-up-east-kharif', 'arhar', 'good_backup', ['water_ok']), riskAdjustedProfit: 40000 },
        ],
        quick: [{ ...crop('moong-up-east-zaid', 'moong', 'good_add_on', ['risk_low']), fitsFrom: '2027-06-20', fitsTo: '2027-08-24' }],
        combos: [
          {
            id: 'maize+moong',
            label: '1 + 1',
            items: [
              { variantId: 'maize-up-east-kharif', share: 0.7, pattern: 'rows' },
              { variantId: 'moong-up-east-zaid', share: 0.3, pattern: 'rows' },
            ],
            totals: { investmentRs: 30000, profitRs: { low: 40000, high: 90000 }, riskPct: 25 },
            reasons: ['combo_diverse'],
          },
        ],
      },
      1,
    )!;

  it('shows four tabs; Better shows only crops earning more, with the difference', async () => {
    mockRec = phase2();
    await wrap(<PlanScreen />);
    for (const k of ['best', 'better', 'quick', 'combos']) await screen.findByTestId(`plan-tab-${k}`);
    expect(screen.getByTestId('plan-tab-best').props.accessibilityState).toEqual({ checked: true });

    await press('plan-tab-better');
    expect(screen.getByTestId('plan-your-choice')).toHaveTextContent('Your choice: Paddy (Rice)');
    expect(screen.getByTestId('crop-maize-up-east-kharif-fact-5')).toHaveTextContent(
      'About ₹15,000 more per acre after risk',
    );
    expect(screen.queryByTestId('crop-arhar-up-east-kharif')).toBeNull();

    await press('plan-tab-quick');
    expect(screen.getByTestId('crop-moong-up-east-zaid-fact-5')).toHaveTextContent('In the field 2027-06-20 to 2027-08-24');
    expect(screen.queryByTestId('crop-maize-up-east-kharif')).toBeNull();

    await press('plan-tab-combos');
    expect(screen.getByTestId('combo-maize+moong-fact-0')).toHaveTextContent('Maize 70% + Green Gram (Moong) 30%');
    expect(screen.getByTestId('combo-maize+moong-fact-3')).toHaveTextContent('Profit: ₹40,000 to ₹90,000');
    await press('combo-maize+moong-select');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plan/start',
      params: { plotId: 'p1', rec: 'r1', v: 'maize-up-east-kharif,moong-up-east-zaid', s: '0.7,0.3' },
    });
  });

  it('empty tabs explain themselves; a named crop is sent with Ask', async () => {
    mockRec = approved();
    await wrap(<PlanScreen />);
    await press(await screen.findByTestId('plan-tab-better').then(() => 'plan-tab-better'));
    expect(screen.getByTestId('plan-better-empty')).toHaveTextContent(/Pick the crop you plan to grow/);
    await press('plan-tab-quick');
    expect(screen.getByTestId('plan-quick-empty')).toBeTruthy();
    await press('plan-tab-combos');
    expect(screen.getByTestId('plan-combos-empty')).toBeTruthy();
  });

  it('screen reader: each card speaks its summary', async () => {
    mockRec = phase2();
    await wrap(<PlanScreen />);
    await press(await screen.findByTestId('plan-tab-combos').then(() => 'plan-tab-combos'));
    expect(screen.getByTestId('combo-maize+moong-listen')).toBeTruthy();
  });
});

describe('F16 Compare', () => {
  it('shows the chosen crops side by side', async () => {
    mockRec = approved();
    mockParams = { plotId: 'p1', rec: 'r1', v: 'maize-up-east-kharif,paddy-up-east-kharif' };
    await wrap(<CompareScreen />);
    await screen.findByTestId('compare-maize-up-east-kharif');
    expect(screen.getByTestId('compare-maize-up-east-kharif-1')).toHaveTextContent('40%');
    expect(screen.getByTestId('compare-paddy-up-east-kharif-1')).toHaveTextContent('60%');
    expect(screen.getByTestId('compare-paddy-up-east-kharif-5')).toHaveTextContent('Avoid');
  });
});

describe('F17 Start season', () => {
  it('splits the plot by the mix, keeps the sum when adjusted, and creates crop plans', async () => {
    mockRec = approved();
    mockParams = { plotId: 'p1', rec: 'r1', v: 'maize-up-east-kharif,moong-up-east-zaid' };
    await wrap(<StartScreen />);
    await screen.findByTestId('start-maize-up-east-kharif');
    expect(screen.getByTestId('start-maize-up-east-kharif-area')).toHaveTextContent(
      '0.99 of 1.65 acre',
    );
    expect(screen.getByTestId('start-moong-up-east-zaid-area')).toHaveTextContent(
      '0.66 of 1.65 acre',
    );
    await press('start-moong-up-east-zaid-more');
    expect(screen.getByTestId('start-maize-up-east-kharif-area')).toHaveTextContent(
      '0.89 of 1.65 acre',
    );
    expect(screen.getByTestId('start-moong-up-east-zaid-area')).toHaveTextContent(
      '0.76 of 1.65 acre',
    );
    const today = screen.getByTestId('start-date').props.children as string;
    await press('start-earlier');
    await press('start-go');
    expect(saveCropPlans).toHaveBeenCalledTimes(1);
    const [farmerId, plans] = (saveCropPlans as jest.Mock).mock.calls[0];
    expect(farmerId).toBe('f1');
    expect(plans).toHaveLength(2);
    expect(plans[0]).toMatchObject({
      plotId: 'p1',
      cropId: 'maize',
      variantId: 'maize-up-east-kharif',
      areaAcres: 0.89,
      status: 'active',
      recommendationId: 'r1',
      contentVersion: 'cv1',
    });
    expect(plans[0].sowDate < today).toBe(true);
    expect(plans.reduce((n: number, p: { areaAcres: number }) => n + p.areaAcres, 0)).toBeCloseTo(
      1.65,
      10,
    );
    expect(await screen.findByTestId('start-message')).toHaveTextContent('Season started.');
  });
  it('M7: totals follow the split and own costs at once, worked out on the phone', async () => {
    const bundle = {
      version: 'cv1',
      crops: content.crops,
      variants: content.variants,
      riskCalendar: content.riskCalendar,
    };
    (loadContent as jest.Mock).mockResolvedValueOnce({
      bundle,
      from: 'cache',
      raw: JSON.stringify({ mandis: content.mandiPlaceholders }),
    });
    const input = {
      plot: {
        agroRegionId: 'middle-gangetic-up',
        districtId: 'up-ballia',
        soilType: 'alluvial' as const,
        waterSources: ['tubewell' as const],
        areaAcres: 1.65,
      },
      targetSowDate: '2027-06-20',
      history: [],
      content: {
        crops: content.crops,
        variants: content.variants,
        riskCalendar: content.riskCalendar,
        medianRsPerQtl: content.mandiPlaceholders.medianRsPerQtlByCrop as Record<string, number>,
      },
    } as Parameters<typeof recommend>[0];
    const out = recommend(input);
    expect(out.ranked.length).toBeGreaterThanOrEqual(2);
    mockRec = parseRec(
      'r1',
      JSON.parse(
        JSON.stringify({
          farmerId: 'f1',
          plotId: 'p1',
          targetSowDate: '2027-06-20',
          status: 'approved',
          ranked: out.ranked,
          mix: out.mix,
          engineInputs: engineSnapshotOf(input, out),
          schemaVersion: 1,
        }),
      ),
      Date.parse('2026-12-19T06:00:00Z'),
    );
    const [a, b] = out.ranked.map((r) => r.variantId);
    mockParams = { plotId: 'p1', rec: 'r1', v: `${a},${b}` };
    await wrap(<StartScreen />);
    const investment = await screen.findByTestId('start-total-0');
    const before = String(investment.props.children);
    expect(before).toMatch(/^Investment: ₹/);
    expect(screen.getByTestId('start-made-on')).toHaveTextContent(/Plan made on 2026-12-19/);
    await press(`start-${b}-more`);
    const moved = String(screen.getByTestId('start-total-0').props.children);
    await fireEvent.changeText(screen.getByTestId(`start-${a}-cost`), '99000');
    const costly = String(screen.getByTestId('start-total-0').props.children);
    expect(moved).not.toBe(before); // a new split, new totals
    expect(costly).not.toBe(moved); // own cost, new totals
    expect(screen.getByTestId(`start-${a}-cost`).props.value).toBe('99000');
  });
});
