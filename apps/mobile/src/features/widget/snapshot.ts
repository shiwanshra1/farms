import type { ContentBundle, HomeDoc } from '@anvaddya/shared';
import { localName } from '@/features/farm/farm';
import { cardModel, cardSky, orderCrops } from '@/features/today/carousel';
import type { WidgetData } from './data';

/** The widget snapshot from what Home already has (no reads): same crop order as the carousel. */
export function widgetSnapshot(home: HomeDoc, bundle: ContentBundle, t: (key: string, vars?: Record<string, string | number>) => string, chain: readonly string[], today: string, now: Date): WidgetData {
  const crops = orderCrops(home.crops, today).map((c) => {
    const m = cardModel(c, today);
    const crop = bundle.crops.find((x) => x.id === c.cropId);
    const stage = bundle.variants.filter((v) => v.cropId === c.cropId).flatMap((v) => v.stages).find((x) => x.key === c.stageKey);
    return {
      title: t('home.corner', { crop: crop ? localName(crop.name, chain) : c.cropId, day: m.daysSinceSowing }),
      health: c.health ? t('home.health', { score: c.health.score, band: t(`home.band.${c.health.band}`) }) : null,
      healthBand: c.health?.band ?? null,
      grownPct: m.grownPct,
      stageArt: stage?.art,
    };
  });
  const w = home.weather.now;
  return {
    crops,
    sky: cardSky(home.weather, now),
    weather: w ? { temp: `${Math.round(w.tempC)}°`, wind: `${Math.round(w.windKph)} km/h`, humidity: `${Math.round(w.humidityPct)}%`, rain: `${Math.round(w.rainChancePct)}%` } : null,
    words: { empty: t('widget.empty'), prev: t('widget.prev'), next: t('widget.next') },
    savedAt: now.toISOString(),
  };
}
