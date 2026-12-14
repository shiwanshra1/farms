import { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { FlatList, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type ContentBundle, type HomeDoc } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Countdown, Counter, ExploreLink, Icon, PagerDots, PressScale, RollingNumber, SkyScene, SpeakerButton } from '@/components';
import type { IconName } from '@/components/Icon';
import { color } from '@/theme';
import { localName } from '@/features/farm/farm';
import { GroundStrip, PlantView } from '@/features/crops/PlantView';
import { cardModel, cardSky, COUNTDOWN_ICON, COUNTDOWN_RING_DAYS, orderCrops } from './carousel';
import { STRIP_DAYS, weatherIcon } from './today';

type HomeCrop = HomeDoc['crops'][number];

/** Icon and word for the current sky (`now.sky`), shown big beside the temperature. */
const NOW_ICON: Record<'sunny' | 'cloudy' | 'rain' | 'storm', IconName> = {
  sunny: 'weather-sunny',
  cloudy: 'weather-cloudy',
  rain: 'weather-rainy',
  storm: 'weather-lightning-rainy',
};
const NOW_WORD = { sunny: 'clear', cloudy: 'cloudy', rain: 'rain', storm: 'storm' } as const;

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
  // Tapping the sky opens the next days inside the card (the forecast lives here, not in its own card).
  const [forecast, setForecast] = useState(false);
  const days = home.weather.days.filter((d) => d.date >= today).slice(0, STRIP_DAYS);
  const crops = orderCrops(home.crops, today);
  const sky = cardSky(home.weather, now);
  const w = home.weather.now;
  // Text on the sky: white on the night sky, ink on the light day skies (solid colours both).
  const ink = sky === 'night' ? color.onHeader : color.ink;
  const line = sky === 'night' ? 'rgba(255,255,255,0.3)' : 'rgba(16,24,40,0.15)';
  const narrow = width < 360;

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
              <SkyScene sky={sky} height={w ? 340 : 260} moonY={w ? 0.6 : 0.45} testID={`home-card-${c.planId}-sky`}>
                <Pressable testID={`home-card-${c.planId}-weather`} onPress={() => setForecast((f) => !f)} accessibilityRole="button" accessibilityState={{ expanded: forecast }} accessibilityLabel={`${t('today.weatherTitle')}. ${forecast ? t('home.hideForecast') : t('home.showForecast')}`} style={{ position: 'absolute', inset: 0 }}>
                  <View className="gap-3 p-4">
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-1">
                        <AppText variant="caption" weight="medium" numberOfLines={1} style={{ color: ink, opacity: 0.85 }}>
                          {t('home.corner', { crop: cropName, day: m.daysSinceSowing })}
                        </AppText>
                      </View>
                      <View className="flex-row items-center gap-2">
                        {c.health ? <Badge testID={`home-card-${c.planId}-health`} tone={c.health.band === 'good' ? 'success' : c.health.band === 'watch' ? 'weather' : 'danger'} icon="heart-pulse" label={t('home.health', { score: c.health.score, band: t(`home.band.${c.health.band}`) })} /> : null}
                        <Counter index={i} count={crops.length} label={t('home.counter', { index: i + 1, count: crops.length })} testID={`home-card-${c.planId}-counter`} />
                      </View>
                    </View>
                    {w ? (
                      <View className="flex-row items-center">
                        {/* The temperature is as tall as both lines of the stats beside it. */}
                        <View className="flex-row items-center gap-1" style={{ flex: 2.2 }}>
                          {/* Digits roll into place when the temperature changes. */}
                          <RollingNumber value={`${Math.round(w.tempC)}°`} lineHeight={narrow ? 46 : 56} weight="bold" testID={`home-card-${c.planId}-temp`} style={{ color: ink, fontSize: narrow ? 42 : 52, letterSpacing: -1 }} />
                          <View className="flex-1 items-start">
                            <Icon name={NOW_ICON[w.sky]} size={narrow ? 22 : 26} color={ink} />
                            <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ color: ink, opacity: 0.85 }}>
                              {t(`weather.sky.${NOW_WORD[w.sky]}`)}
                            </AppText>
                          </View>
                        </View>
                        {(
                          [
                            { icon: 'weather-windy', value: `${Math.round(w.windKph)} km/h`, label: t('home.wind'), spoken: t('home.wind') },
                            { icon: 'water-percent', value: `${Math.round(w.humidityPct)}%`, label: t('home.humidity'), spoken: t('home.humidity') },
                            { icon: 'weather-rainy', value: `${Math.round(w.rainChancePct)}%`, label: t('home.rainShort'), spoken: t('home.rainChance') },
                          ] as const
                        ).map((x) => (
                          <View key={x.label} accessible accessibilityLabel={`${x.spoken} ${x.value}`} className="flex-1 items-center border-l px-1" style={{ borderColor: line }}>
                            <View className="flex-row items-center gap-1">
                              <Icon name={x.icon} size={16} color={ink} />
                              <AppText variant="caption" weight="bold" tabular numberOfLines={1} style={{ color: ink }}>
                                {x.value}
                              </AppText>
                            </View>
                            <AppText variant="caption" numberOfLines={1} style={{ color: ink, opacity: 0.8, fontSize: 11 }}>
                              {x.label}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {/* The crop's name sits under the temperature, on the left of the sky. */}
                    <View style={{ maxWidth: '60%' }}>
                          <AppText variant="headline" weight="bold" testID={`home-card-${c.planId}-name`} numberOfLines={1} style={{ color: ink }}>
                            {cropName}
                          </AppText>
                          {cropEn ? (
                            <AppText variant="caption" style={{ color: ink, opacity: 0.8 }}>
                              {cropEn}
                            </AppText>
                          ) : null}
                          {c.plotName || area ? (
                            <AppText variant="caption" numberOfLines={1} style={{ color: ink, opacity: 0.9 }}>
                              {[c.plotName, area].filter(Boolean).join(' · ')}
                            </AppText>
                          ) : null}
                    </View>
                  </View>
                  {/* Soil edge to edge, 48 dp tall; the 110-wide plant (132 tall, soil line 22 from its
                      bottom) stands on its top edge: bottom offset 48 - 22 = 26. Its top stays below
                      the crop name; the moon sits right of it. */}
                  <GroundStrip height={48} now={now} progress={m.grownPct / 100} stageArt={stage?.art} />
                  <View className="absolute left-0 right-0 items-center" style={{ bottom: 26 }} pointerEvents="none">
                    <View style={{ width: 110 }}>
                      <PlantView noSky noGround testID={`home-card-${c.planId}-plant`} progress={m.grownPct / 100} stageArt={stage?.art} label={`${cropName}, ${stageName}`} />
                    </View>
                  </View>
                </Pressable>
              </SkyScene>
              {forecast && days.length ? (
                <View testID={`home-card-${c.planId}-forecast`} className="gap-2 border-b border-border bg-surface-muted px-4 py-3">
                  <View className="flex-row gap-2">
                    {days.map((d) => (
                      <View key={d.date} testID={`today-day-${d.date}`} className="flex-1 items-center rounded-tile bg-surface py-2" style={{ borderCurve: 'continuous' }}>
                        <AppText variant="caption" weight="bold">
                          {d.date === today ? t('today.todayShort') : d.date.slice(8)}
                        </AppText>
                        <Icon name={weatherIcon(d.symbol)} size={22} color={color.primary} />
                        <AppText variant="caption" tabular>{`${Math.round(d.tMaxC)}°/${Math.round(d.tMinC)}°`}</AppText>
                        <AppText variant="caption" tone="muted" tabular>{`${Math.round(d.rainMm)} mm`}</AppText>
                      </View>
                    ))}
                  </View>
                  <PressScale testID="today-weather-more" onPress={() => router.push('/weather')} accessibilityRole="button" accessibilityLabel={t('today.allWeather')} className="min-h-11 flex-row items-center justify-center gap-1">
                    <AppText weight="bold" tone="primary">
                      {t('today.allWeather')}
                    </AppText>
                    <Icon name="chevron-right" size={18} color={color.primary} />
                  </PressScale>
                </View>
              ) : null}
              <View className="gap-3 p-4">
                <View className="flex-row items-center gap-2">
                  <AppText className="flex-1" testID={`home-card-${c.planId}-stage`}>
                    <AppText weight="bold">{stageName}</AppText>
                    {` · ${t('home.grown', { pct: m.grownPct })}`}
                  </AppText>
                  <SpeakerButton text={speak} testID={`home-card-${c.planId}-speak`} />
                </View>
                <View className="h-2 overflow-hidden rounded-chip bg-surface-muted" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View className="h-2 bg-growth" style={{ width: `${m.grownPct}%` }} />
                </View>
                <View testID={`home-card-${c.planId}-days`} accessible accessibilityLabel={daysLine} className="flex-row items-center rounded-tile border border-border">
                  {(
                    [
                      { icon: 'calendar-month-outline', n: m.daysSinceSowing, words: t('home.sinceSowing') },
                      { icon: 'sprout', n: m.daysToHarvest, words: t('home.toHarvest') },
                    ] as const
                  ).map((x, j) => (
                    <View key={x.icon} className={`flex-1 flex-row items-center gap-2 px-3 py-2 ${j ? 'border-l border-border' : ''}`}>
                      <Icon name={x.icon} size={20} color={j ? color.growth : color.primary} />
                      <AppText variant="caption" className="flex-1" numberOfLines={2}>
                        <AppText variant="caption" weight="bold" tabular>{`${x.n} `}</AppText>
                        {x.words}
                      </AppText>
                    </View>
                  ))}
                </View>
                {c.earnings ? (
                  <View className="flex-row items-center gap-2" testID={`home-card-${c.planId}-earnings`}>
                    <Icon name="cash-multiple" size={22} color={color.primary} />
                    <AppText weight="medium" tabular className="flex-1">
                      {t('home.earnings', { low: formatINR(c.earnings.lowRs), high: formatINR(c.earnings.highRs) })}
                    </AppText>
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
