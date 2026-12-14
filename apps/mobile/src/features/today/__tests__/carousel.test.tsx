import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as content from '@anvaddya/content';
import type { ContentBundle, HomeDoc } from '@anvaddya/shared';
import { I18nProvider } from '@/i18n/context';
import { CropCarousel } from '../CropCarousel';
import { cardModel, cardSky, orderCrops, pad2 } from '../carousel';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const TODAY = '2026-12-13';
const NOON = new Date('2026-12-13T06:30:00Z'); // 12:00 IST
const bundle = { ...content, version: 'v1' } as unknown as ContentBundle;
type Crop = HomeDoc['crops'][number];
const wheat: Crop = {
  planId: 'cp1',
  plotId: 'p1',
  cropId: 'wheat',
  day: 33,
  totalDays: 130,
  stageKey: 'vegetative',
  plotName: 'Khet 1',
  areaAcres: 2.5,
  variantId: 'wheat-up-east-rabi',
  sowDate: '2026-11-10',
  nextTasks: [
    { kind: 'spray', dueOn: '2026-12-16' },
    { kind: 'fertiliser', dueOn: '2026-12-13' },
    { kind: 'irrigation', dueOn: '2026-12-20' },
  ],
};
const mustard: Crop = {
  planId: 'cp2',
  plotId: 'p2',
  cropId: 'mustard',
  day: 49,
  totalDays: 115,
  stageKey: 'flowering',
  variantId: 'mustard-up-east-rabi',
  sowDate: '2026-10-25',
  nextTasks: [
    { kind: 'spray', dueOn: '2026-12-24' },
    { kind: 'weeding', dueOn: '2026-12-15' },
  ],
};
const home = (crops: Crop[], extra: Partial<HomeDoc['weather']> = {}): HomeDoc =>
  ({
    farmerId: 'f1',
    weather: { cell: 'c1', days: [], risk: false, now: { tempC: 22, windKph: 9, humidityPct: 61, rainChancePct: 17, sky: 'cloudy' }, ...extra },
    crops,
    bundleVersion: 'v1',
    builtAt: NOON,
  }) as unknown as HomeDoc;
const show = (h: HomeDoc) => render(<I18nProvider initial="en"><CropCarousel home={h} bundle={bundle} today={TODAY} now={NOON} /></I18nProvider>);

beforeEach(() => jest.clearAllMocks());

describe('cardModel', () => {
  it('days since sowing / to harvest, % grown and the three countdowns in order', () => {
    expect(cardModel(wheat, TODAY)).toEqual({
      daysSinceSowing: 33,
      daysToHarvest: 97,
      grownPct: 25,
      countdowns: [
        { kind: 'spray', dueOn: '2026-12-16', daysLeft: 3 },
        { kind: 'fertiliser', dueOn: '2026-12-13', daysLeft: 0 },
        { kind: 'irrigation', dueOn: '2026-12-20', daysLeft: 7 },
      ],
    });
  });
  it('hides missing kinds and tasks already past (old home doc); falls back to day without sowDate', () => {
    expect(cardModel(mustard, TODAY).countdowns.map((c) => c.kind)).toEqual(['spray']);
    expect(cardModel(wheat, '2026-12-18').countdowns.map((c) => c.kind)).toEqual(['irrigation']);
    const { sowDate: _s, ...noSow } = wheat;
    expect(cardModel(noSow, TODAY).daysSinceSowing).toBe(33);
    expect(cardModel({ ...wheat, sowDate: '2026-01-01' }, TODAY)).toMatchObject({ grownPct: 100, daysToHarvest: 0 });
  });
  it('orders cards by next due task', () => {
    expect(orderCrops([mustard, wheat], TODAY).map((c) => c.planId)).toEqual(['cp1', 'cp2']);
    expect(pad2(5)).toBe('05');
  });
  it('sky: night by the IST clock, else weather.now, else the day symbol', () => {
    expect(cardSky(home([]).weather, new Date('2026-12-13T15:00:00Z'))).toBe('night');
    expect(cardSky(home([]).weather, NOON)).toBe('cloudy');
    const w = { cell: 'c', risk: false, days: [{ date: TODAY, tMaxC: 1, tMinC: 0, rainMm: 30, windKmh: 1, symbol: 'heavyrain' }] } as HomeDoc['weather'];
    expect(cardSky(w, NOON)).toBe('rain');
    expect(cardSky(undefined, NOON)).toBe('sunny');
  });
});

describe('U4 crop carousel', () => {
  it('test farmer (wheat + mustard): 2 cards with counter, day, stage and countdowns', async () => {
    await show(home([mustard, wheat]));
    expect(screen.getByTestId('home-card-cp1-counter')).toHaveTextContent('01 / 02');
    expect(screen.getByTestId('home-card-cp2-counter')).toHaveTextContent('02 / 02');
    expect(screen.getByTestId('home-card-cp1-name')).toHaveTextContent('Wheat');
    expect(screen.getByTestId('home-card-cp1-days').props.accessibilityLabel).toBe('33 days since sowing · 97 days to harvest');
    expect(screen.getByTestId('home-card-cp1-stage')).toHaveTextContent(/25% grown/);
    expect(screen.getByTestId('home-card-cp1-due-spray')).toHaveTextContent(/Spray in 3 days/);
    expect(screen.getByTestId('home-card-cp1-due-fertiliser')).toHaveTextContent(/Fertiliser today/);
    expect(screen.getByTestId('home-card-cp1-due-irrigation')).toHaveTextContent(/Irrigation in 7 days/);
    expect(screen.queryByTestId('home-card-cp2-due-fertiliser')).toBeNull();
    expect(screen.getByText('Khet 1 · 2.5 acres')).toBeTruthy();
    expect(screen.getByTestId('home-card-cp1-temp').props.accessibilityLabel).toBe('22°');
    expect(screen.getByTestId('home-dots-0-on', { includeHiddenElements: true })).toBeTruthy();
    // Health and earnings stay hidden until D6 fills them.
    expect(screen.queryByTestId('home-card-cp1-health')).toBeNull();
    expect(screen.queryByTestId('home-card-cp1-earnings')).toBeNull();
  });

  it('Explore opens crop detail; screen-reader next/previous actions on each card', async () => {
    await show(home([wheat, mustard]));
    await fireEvent.press(screen.getByTestId('home-card-cp1-explore'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/crop/[planId]', params: { planId: 'cp1' } });
    const card = screen.getByTestId('home-card-cp1');
    expect(card.props.accessibilityActions.map((a: { label: string }) => a.label)).toEqual(['Next crop', 'Previous crop']);
  });

  it('health and earnings show when the home doc has them, with an estimate chip', async () => {
    await show(home([{ ...wheat, health: { score: 82, band: 'good', reasons: [] }, earnings: { lowRs: 38000, highRs: 46000, confidence: 'low' } } as Crop]));
    expect(screen.getByTestId('home-card-cp1-health')).toHaveTextContent(/Health 82 · Good/);
    expect(screen.getByTestId('home-card-cp1-earnings')).toHaveTextContent(/Expected earnings ₹38,000–₹46,000/);
    expect(screen.getByTestId('home-card-cp1-earnings')).toHaveTextContent(/Estimate/);
  });

  it('empty states: no crop → Add crop; no field → Mark my field', async () => {
    await show(home([]));
    await fireEvent.press(screen.getByTestId('home-empty-add'));
    expect(router.push).toHaveBeenCalledWith('/crop/add');
    await screen.unmount();
    await show(home([], { cell: '' }));
    expect(screen.getByTestId('home-empty-add')).toHaveTextContent(/Mark my field/);
  });
});
