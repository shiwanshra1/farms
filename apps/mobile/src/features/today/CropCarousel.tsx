import { useRef, useState } from 'react';
import { FlatList, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type ContentBundle, type HomeDoc } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, CornerTag, Countdown, Counter, ExploreLink, PagerDots, SkyScene, SpeakerButton, WeatherChip } from '@/components';
import { localName } from '@/features/farm/farm';
import { PlantView } from '@/features/crops/PlantView';
import { cardModel, cardSky, COUNTDOWN_ICON, COUNTDOWN_RING_DAYS, orderCrops } from './carousel';

type HomeCrop = HomeDoc['crops'][number];

/** Card width = screen − 24 dp margin; the next card peeks by 16 dp. */
const SIDE = 12;
const GAP = 8;
const PEEK = 16;

function stageOf(bundle: ContentBundle, c: HomeCrop) {
  for (const v of bundle.variants) {
    if (v.cropId !== c.cropId) continue;
    const s = v.stages.find((x) => x.key === c.stageKey);
    if (s) return s;
  }
  return undefined;
}

/**
 * U4 Home crop carousel (UX 1.1 §5.1): one card per active crop from the `home` doc (no extra
 * reads). Sky + weather chips + plant, then day, stage, % grown, countdowns and Explore.
 */
export function CropCarousel({ home, bundle, today, now = new Date() }: { home: HomeDoc; bundle: ContentBundle; today: string; now?: Date }) {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { width } = useWindowDimensions();
  const cardW = Math.max(240, width - SIDE * 2 - PEEK);
  const list = useRef<FlatList<HomeCrop>>(null);
  const [index, setIndex] = useState(0);
  const crops = orderCrops(home.crops, today);
  const sky = cardSky(home.weather, now);
  const w = home.weather.now;

  if (!crops.length) {
    const noFarm = !home.weather.cell;
    return (
      <Card testID="home-empty" title={t('home.emptyTitle')} speak={`${t('home.emptyTitle')}. ${t(noFarm ? 'home.emptyNoFarm' : 'home.emptyBody')}`}>
        <SkyScene sky={sky} height={140} testID="home-empty-sky" />
        <AppText>{t(noFarm ? 'home.emptyNoFarm' : 'home.emptyBody')}</AppText>
        <BigButton
          testID="home-empty-add"
          label={t(noFarm ? 'home.markLand' : 'home.addCrop')}
          icon={noFarm ? 'map-marker-plus-outline' : 'sprout'}
          onPress={() => router.push(noFarm ? '/farm' : '/crop/add')}
        />
      </Card>
    );
  }

  const go = (i: number) => {
    const next = Math.max(0, Math.min(crops.length - 1, i));
    list.current?.scrollToIndex({ index: next, animated: true });
    setIndex(next);
  };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(e.nativeEvent.contentOffset.x / (cardW + GAP)));

  return (
    <View className="gap-2">
      <FlatList
        ref={list}
        testID="home-carousel"
        data={crops}
        keyExtractor={(c) => c.planId}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardW + GAP}
        decelerationRate="fast"
        disableIntervalMomentum
        onMomentumScrollEnd={onEnd}
        contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
        getItemLayout={(_, i) => ({ length: cardW + GAP, offset: (cardW + GAP) * i, index: i })}
        renderItem={({ item: c, index: i }) => {
          const m = cardModel(c, today);
          const stage = stageOf(bundle, c);
          const stageName = stage ? localName(stage.name, chain) : c.stageKey;
          const crop = bundle.crops.find((x) => x.id === c.cropId);
          const cropName = crop ? localName(crop.name, chain) : c.cropId;
          const cropEn = crop && lang !== 'en' ? crop.name.en : null;
          const area = c.areaAcres ? t('home.acres', { count: c.areaAcres }) : null;
          const daysLine = t('home.daysLine', { since: m.daysSinceSowing, left: m.daysToHarvest });
          const countdownText = (kind: (typeof m.countdowns)[number]) =>
            `${t(`home.task.${kind.kind}`)} ${kind.daysLeft <= 0 ? t('ui.dueToday') : t('ui.inDays', { count: kind.daysLeft })}`;
          const speak = [
            cropName,
            [c.plotName, area].filter(Boolean).join(', '),
            `${stageName}, ${t('home.grown', { pct: m.grownPct })}`,
            daysLine,
            ...m.countdowns.map(countdownText),
            c.health ? t('home.health', { score: c.health.score, band: t(`home.band.${c.health.band}`) }) : '',
            c.earnings ? t('home.earnings', { low: formatINR(c.earnings.lowRs), high: formatINR(c.earnings.highRs) }) : '',
          ]
            .filter(Boolean)
            .join('. ');
          return (
            <View
              testID={`home-card-${c.planId}`}
              style={{ width: cardW }}
              className="overflow-hidden rounded-card border border-border bg-surface"
              accessible={false}
              accessibilityActions={[
                { name: 'increment', label: t('home.nextCrop') },
                { name: 'decrement', label: t('home.prevCrop') },
              ]}
              onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? i + 1 : i - 1)}
            >
              <SkyScene sky={sky} height={250} testID={`home-card-${c.planId}-sky`}>
                {w ? (
                  <View className="flex-row flex-wrap gap-1 p-2">
                    <WeatherChip icon="thermometer" value={`${w.tempC}°`} label={t('home.temp')} testID={`home-card-${c.planId}-temp`} />
                    <WeatherChip icon="weather-windy" value={`${w.windKph} km/h`} label={t('home.wind')} />
                    <WeatherChip icon="water-percent" value={`${w.humidityPct}%`} label={t('home.humidity')} />
                    <WeatherChip icon="weather-rainy" value={`${w.rainChancePct}%`} label={t('home.rainChance')} />
                  </View>
                ) : null}
                <View className="absolute bottom-0 left-0 right-0 items-center" style={{ height: 190 }}>
                  <View style={{ width: 160 }}>
                    <PlantView noSky testID={`home-card-${c.planId}-plant`} progress={m.grownPct / 100} stageArt={stage?.art} label={`${cropName}, ${stageName}`} />
                  </View>
                </View>
                <View className="absolute right-2 top-2" style={{ marginTop: w ? 44 : 0 }}>
                  <Counter index={i} count={crops.length} label={t('home.counter', { index: i + 1, count: crops.length })} testID={`home-card-${c.planId}-counter`} />
                </View>
                {c.health ? (
                  <View className="absolute left-2" style={{ top: w ? 52 : 8 }}>
                    <Badge testID={`home-card-${c.planId}-health`} tone={c.health.band === 'good' ? 'success' : c.health.band === 'watch' ? 'weather' : 'danger'} icon="heart-pulse" label={t('home.health', { score: c.health.score, band: t(`home.band.${c.health.band}`) })} />
                  </View>
                ) : null}
              </SkyScene>
              <View className="gap-2 p-4">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1 gap-1">
                    <CornerTag text={t('home.corner', { crop: (crop?.name.en ?? c.cropId).toUpperCase(), day: m.daysSinceSowing })} />
                    <AppText variant="title" weight="bold" testID={`home-card-${c.planId}-name`}>
                      {cropName}
                    </AppText>
                    {cropEn ? (
                      <AppText variant="caption" tone="muted">
                        {cropEn}
                      </AppText>
                    ) : null}
                    {c.plotName || area ? <AppText tone="muted">{[c.plotName, area].filter(Boolean).join(' · ')}</AppText> : null}
                  </View>
                  <SpeakerButton text={speak} testID={`home-card-${c.planId}-speak`} />
                </View>
                <AppText weight="medium" testID={`home-card-${c.planId}-stage`}>
                  {`${stageName} · ${t('home.grown', { pct: m.grownPct })}`}
                </AppText>
                <View className="h-2 overflow-hidden rounded-chip bg-surface-muted" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View className="h-2 bg-growth" style={{ width: `${m.grownPct}%` }} />
                </View>
                <AppText testID={`home-card-${c.planId}-days`}>{daysLine}</AppText>
                {c.earnings ? (
                  <View className="flex-row flex-wrap items-center gap-2" testID={`home-card-${c.planId}-earnings`}>
                    <AppText weight="medium">{t('home.earnings', { low: formatINR(c.earnings.lowRs), high: formatINR(c.earnings.highRs) })}</AppText>
                    <Badge tone="weather" icon="information-outline" label={t('ui.estimate')} />
                  </View>
                ) : null}
                {m.countdowns.length ? (
                  <View className="flex-row gap-2">
                    {m.countdowns.map((k) => (
                      <Countdown
                        key={k.kind}
                        testID={`home-card-${c.planId}-due-${k.kind}`}
                        icon={COUNTDOWN_ICON[k.kind]}
                        text={countdownText(k)}
                        daysLeft={k.daysLeft}
                        interval={Math.max(COUNTDOWN_RING_DAYS, k.daysLeft)}
                      />
                    ))}
                  </View>
                ) : null}
                <ExploreLink label={t('ui.explore')} testID={`home-card-${c.planId}-explore`} onPress={() => router.push({ pathname: '/crop/[planId]', params: { planId: c.planId } })} />
              </View>
            </View>
          );
        }}
      />
      {crops.length > 1 ? <PagerDots index={index} count={crops.length} testID="home-dots" /> : null}
    </View>
  );
}
