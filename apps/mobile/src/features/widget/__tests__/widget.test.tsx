import AsyncStorage from '@react-native-async-storage/async-storage';
import * as content from '@anvaddya/content';
import type { ContentBundle, HomeDoc } from '@anvaddya/shared';
import { en } from '@/i18n/en';
import { t as translate } from '@/i18n';
import { CropWidget } from '../CropWidget';
import { loadIndex, saveWidgetData, step, type WidgetData } from '../data';
import { widgetTaskHandler } from '../handler';
import { widgetSceneSvg } from '../scene';
import { widgetSnapshot } from '../snapshot';

jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const TODAY = '2026-12-13';
const NIGHT = new Date('2026-12-13T16:30:00Z'); // 22:00 IST
const bundle = { ...content, version: 'v1' } as unknown as ContentBundle;
type Crop = HomeDoc['crops'][number];
const crop = (planId: string, cropId: string, sowDate: string, extra: Partial<Crop> = {}): Crop =>
  ({ planId, plotId: 'p1', cropId, day: 9, totalDays: 130, stageKey: 'germination', variantId: `${cropId}-up-east-rabi`, sowDate, nextTasks: [], ...extra }) as Crop;
const home = (crops: Crop[]): HomeDoc =>
  ({ farmerId: 'f1', weather: { cell: 'c1', days: [], risk: false, now: { tempC: 10.4, windKph: 9, humidityPct: 88, rainChancePct: 0, sky: 'cloudy' } }, crops, bundleVersion: 'v1', builtAt: NIGHT }) as unknown as HomeDoc;
const t = (k: string, v?: Record<string, string | number>) => translate(k, v, 'en');

beforeEach(() => AsyncStorage.clear());

describe('home-screen widget', () => {
  it('snapshot: crop + day, health, rounded weather, night sky; no extra reads needed', () => {
    const d = widgetSnapshot(home([crop('cp1', 'wheat', '2026-12-04', { health: { score: 92, band: 'good', reasons: [] } })]), bundle, t, ['en'], TODAY, NIGHT);
    expect(d.crops[0]).toMatchObject({ title: 'Wheat · Day 9', health: 'Health 92 · Good', healthBand: 'good' });
    expect(d.weather).toEqual({ temp: '10°', wind: '9 km/h', humidity: '88%', rain: '0%' });
    expect(d.sky).toBe('night');
  });

  it('scene: one SVG in solid colours with soil, plant and a moon only at night', () => {
    const night = widgetSceneSvg({ sky: 'night', progress: 0.07, now: NIGHT });
    expect(night).not.toMatch(/Gradient/);
    expect(night).toMatch(/viewBox="0 200 200 40"/); // soil band, full width
    expect(night).toMatch(/<svg x="70" y="112"/); // plant on the soil
    expect(night.match(/r="13"/)).toHaveLength(1); // the moon
    expect(widgetSceneSvg({ sky: 'sunny', progress: 0.5, now: NIGHT })).not.toMatch(/r="13"/);
  });

  it('‹ › wrap around; buttons only show with more than one crop', async () => {
    expect([step(0, 1, 3), step(2, 1, 3), step(0, -1, 3), step(0, 1, 0)]).toEqual([1, 0, 2, 0]);
    const two: WidgetData = widgetSnapshot(home([crop('cp1', 'wheat', '2026-12-04'), crop('cp2', 'mustard', '2026-11-20')]), bundle, t, ['en'], TODAY, NIGHT);
    const one: WidgetData = { ...two, crops: two.crops.slice(0, 1) };
    // The widget is a plain element tree (drawn natively); look for the ‹ › click actions in it.
    const actions = (el: React.ReactElement): string[] => {
      const p = el.props as { clickAction?: string; children?: React.ReactNode };
      const kids = ([] as React.ReactNode[]).concat(p.children ?? []).flat(5);
      return [p.clickAction ?? '', ...kids.flatMap((k) => (k && typeof k === 'object' && 'props' in k ? actions(k as React.ReactElement) : []))];
    };
    const expand = (el: React.ReactElement): React.ReactElement => (typeof el.type === 'function' ? expand((el.type as (p: unknown) => React.ReactElement)(el.props)) : el);
    expect(actions(expand(<CropWidget data={two} index={0} now={NIGHT} emptyText="" />))).toEqual(expect.arrayContaining(['OPEN_APP', 'PREV', 'NEXT']));
    expect(actions(expand(<CropWidget data={one} index={0} now={NIGHT} emptyText="" />))).not.toContain('NEXT');
  });

  it('handler: Next moves to the following crop and remembers it; empty before Home has run', async () => {
    const renderWidget = jest.fn();
    const info = { widgetName: 'CropCard', widgetId: 1, width: 180, height: 180, screenInfo: { screenHeightDp: 800, screenWidthDp: 400, density: 2, densityDpi: 320, fontScale: 1 } };
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_ADDED', renderWidget });
    expect(renderWidget.mock.calls[0][0].props).toMatchObject({ data: null, emptyText: en.widget.empty });
    await saveWidgetData(widgetSnapshot(home([crop('cp1', 'wheat', '2026-12-04'), crop('cp2', 'mustard', '2026-11-20')]), bundle, t, ['en'], TODAY, NIGHT));
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_CLICK', clickAction: 'NEXT', renderWidget });
    expect(renderWidget.mock.calls[1][0].props.index).toBe(1);
    expect(await loadIndex()).toBe(1);
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_CLICK', clickAction: 'NEXT', renderWidget });
    expect(await loadIndex()).toBe(0);
  });
});
