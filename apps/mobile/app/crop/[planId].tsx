import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, ExploreLink, Skeleton, SkyScene, StatTile, TextField } from '@/components';
import { localName } from '@/features/farm/farm';
import { PlantView } from '@/features/crops/PlantView';
import { TaskCard } from '@/features/crops/TaskCard';
import { nextTasks, stageSteps, timeline, yieldRange } from '@/features/crops/crop';
import { useCrop } from '@/features/crops/useCrop';
import { saveVariety } from '@/features/crops/api';
import { loadPlotCached, type SavedPlot } from '@/features/plots/api';
import { PlotMap } from '@/features/plots/PlotMap';
import { cardSky } from '@/features/today/carousel';
import { istToday } from '@/features/plan/plan';
import { useHome } from '@/features/today/api';
import { SuggestionCard } from '@/features/suggest/SuggestionCard';
import { FieldWeather } from '@/features/weather/FieldWeather';

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

/**
 * F19 → U5 Crop detail (UX 1.1 §5.2): hero sky + plant, field outline, stage timeline, stats,
 * next 5 tasks with Done, and the money card (cost now; income and profit arrive with D5).
 * Cost: 1 plan read + 1 logs query (as before) + the plot from the phone's cache (usually 0).
 * A20 weather and risk: 0 reads when the plot shares the home cell, else 1 (loadPlotWeather).
 */
export default function CropDetailScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { data, failed, reload, markDone, saving, problem } = useCrop(planId);
  const [plot, setPlot] = useState<SavedPlot | null>(null);
  const [variety, setVariety] = useState<string | null>(null);
  const [varietyMsg, setVarietyMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  // Earnings and suggestions come with the home doc (same listener as Today; no extra read).
  const { home, loading: homeLoading } = useHome(data?.farmerId ?? null);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const farmerId = data?.farmerId;
  const plotId = data?.plan.plotId;
  useEffect(() => {
    if (!farmerId || !plotId) return;
    let live = true;
    void loadPlotCached(farmerId, plotId).then(
      (p) => live && setPlot(p),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [farmerId, plotId]);

  if (failed) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText tone="danger" testID="crop-missing">
          {t('crop.notFound')}
        </AppText>
        <BigButton testID="crop-back" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }
  if (!data) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  const today = istToday();
  const tl = timeline(data.plan.sowDate, data.variant, today);
  const stageName = tl.stage ? localName(tl.stage.name, chain) : '';
  const status = tl.notStarted ? t('crop.notStarted', { date: data.plan.sowDate }) : tl.finished ? t('crop.finished') : t('crop.dayOf', { day: tl.day, total: tl.totalDays });
  const tasks = nextTasks(data.plan.sowDate, data.template, data.done, today);
  const pressing = tasks.find((x) => x.due <= today);
  const steps = stageSteps(data.plan.sowDate, data.variant.stages, today);
  const since = Math.max(0, daysBetween(data.plan.sowDate, today));
  const left = Math.max(0, data.variant.durationDays - since);
  const grown = Math.round(tl.progress * 100);
  const area = data.plan.areaAcres;
  const yields = yieldRange(data.variant, area);
  const cost = data.variant.costPerAcreRs > 0 ? formatINR(Math.round(data.variant.costPerAcreRs * area)) : null;
  const homeCrop = home?.crops.find((c) => c.planId === data.plan.id);
  const earnings = homeCrop?.earnings;
  const earningsLine = earnings ? t('projection.cardLine', { low: formatINR(earnings.lowRs).replace('₹', ''), high: formatINR(earnings.highRs).replace('₹', '') }) : '';
  const mySuggestions = (home?.suggestions ?? []).filter((x) => x.planId === data.plan.id);
  const names = { crop: (id: string) => (id === data.plan.cropId ? data.cropName : id), scheme: (id: string) => id };
  const next = tasks[0];
  const nextWhen = next ? (next.due <= today ? t('ui.dueToday') : t('ui.inDays', { count: daysBetween(today, next.due) })) : '';
  const speak = [
    data.cropName,
    status,
    stageName ? t('crop.stage', { stage: stageName }) : '',
    next ? t('crop.nextTaskSay', { task: localName(next.task.title, chain), when: nextWhen }) : '',
    cost ? t('crop.projectionCost', { cost }) : '',
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="crop" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={data.cropName} speak={speak}>
          <View className="overflow-hidden rounded-card">
            <SkyScene sky={cardSky(undefined, new Date())} height={300} testID="crop-sky">
              <View className="absolute bottom-0 left-0 right-0 items-center">
                <View style={{ width: 220 }}>
                  <PlantView
                    noSky
                    testID="crop-plant"
                    progress={tl.progress}
                    stageArt={tl.stage?.art}
                    taskKind={pressing?.task.kind}
                    label={t('crop.plantArt', { crop: data.cropName, pct: grown })}
                  />
                </View>
              </View>
            </SkyScene>
          </View>
          <AppText variant="title" testID="crop-day">
            {status}
          </AppText>
          {stageName ? <AppText testID="crop-stage">{t('crop.stage', { stage: stageName })}</AppText> : null}
        </Card>

        {plot ? (
          <Card title={t('crop.plotTitle')} speak={`${t('crop.plotTitle')}: ${plot.name}`}>
            <Pressable
              testID="crop-plot"
              accessibilityRole="button"
              accessibilityLabel={`${t('crop.openPlot')}: ${plot.name}`}
              onPress={() => router.push({ pathname: '/farm/[plotId]', params: { plotId: plot.id } })}
            >
              <PlotMap boundary={plot.boundary} height={160} testID="crop-plot-map" />
              <AppText weight="medium">{`${plot.name} · ${t('crop.acres', { area: Math.round(plot.areaAcres * 100) / 100 })}`}</AppText>
            </Pressable>
          </Card>
        ) : null}

        {/* A34: the seed variety of this crop (free text; 1 write on Save). */}
        <Card title={t('crop.variety')} speak={`${t('crop.variety')}: ${data.plan.variety ?? t('crop.varietyNone')}`}>
          <TextField testID="crop-variety" label={t('crop.varietyLabel')} placeholder={t('crop.varietyHint')} maxLength={60} value={variety ?? data.plan.variety ?? ''} onChangeText={setVariety} />
          {varietyMsg ? (
            <AppText testID="crop-variety-msg" tone={varietyMsg.bad ? 'danger' : 'success'}>
              {varietyMsg.text}
            </AppText>
          ) : null}
          <BigButton
            testID="crop-variety-save"
            label={t('crop.varietySave')}
            icon="content-save"
            variant="secondary"
            disabled={variety === null || variety.trim() === (data.plan.variety ?? '')}
            onPress={() => {
              const v = variety ?? '';
              saveVariety(data.farmerId, data.plan.id, v).then(
                () => setVarietyMsg({ text: t('crop.varietySaved') }),
                () => setVarietyMsg({ text: t('crop.varietyFailed'), bad: true }),
              );
              // Offline: the write is queued; the field keeps what the farmer typed.
              setVarietyMsg({ text: t('crop.varietySaved') });
            }}
          />
        </Card>

        {plot ? (
          <FieldWeather
            mode="crop"
            testID="crop-weather"
            cell={plot.h3Cell}
            home={home}
            homeLoading={homeLoading}
            crops={[{ planId: data.plan.id, name: data.cropName, sowDate: data.plan.sowDate, variantId: data.plan.variantId }]}
          />
        ) : null}

        <AppText variant="title">{t('crop.timelineTitle')}</AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" testID="crop-stages">
          {steps.map((s) => (
            <View
              key={s.key}
              testID={`crop-stage-${s.key}${s.state === 'current' ? '-now' : ''}`}
              accessible
              accessibilityLabel={`${localName(s.stage.name, chain)}, ${t('crop.stageFrom', { date: s.from })}${s.state === 'current' ? `, ${t('crop.stageNow')}` : ''}`}
              className={`min-w-[120px] gap-1 rounded-tile border p-3 ${s.state === 'current' ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
            >
              <AppText weight="bold">{localName(s.stage.name, chain)}</AppText>
              <AppText variant="caption" tone="muted">
                {t('crop.stageFrom', { date: s.from })}
              </AppText>
              {s.state === 'current' ? <Badge tone="todo" icon="map-marker" label={t('crop.stageNow')} /> : null}
            </View>
          ))}
        </ScrollView>

        <AppText variant="title">{t('crop.statsTitle')}</AppText>
        <View className="flex-row flex-wrap gap-2" testID="crop-stats">
          <View className="w-[48%]">
            <StatTile label={t('crop.statSince')} value={String(since)} testID="crop-stat-since" />
          </View>
          <View className="w-[48%]">
            <StatTile label={t('crop.statLeft')} value={String(left)} testID="crop-stat-left" />
          </View>
          <View className="w-[48%]">
            <StatTile label={t('crop.statGrown')} value={`${grown}%`} testID="crop-stat-grown" />
          </View>
          <View className="w-[48%]">
            <StatTile label={t('crop.statArea')} value={t('crop.acres', { area })} testID="crop-stat-area" />
          </View>
          {yields ? (
            <View className="w-[48%]">
              <StatTile label={`${t('crop.statYield')} (${t('ui.estimate')})`} value={t('crop.yieldRange', yields)} testID="crop-stat-yield" />
            </View>
          ) : null}
        </View>

        <AppText variant="title">{t('crop.nextTasksTitle')}</AppText>
        {tasks.length ? (
          tasks.map((item) => (
            <TaskCard key={item.task.id} item={item} today={today} saving={saving === item.task.id} failed={problem === item.task.id} onDone={() => void markDone(item.task.id)} />
          ))
        ) : (
          <AppText tone="muted" testID="crop-no-tasks">
            {t('crop.noNextTasks')}
          </AppText>
        )}
        <BigButton testID="crop-care" label={t('crop.carePlan')} icon="clipboard-list-outline" onPress={() => router.push({ pathname: '/crop/care', params: { planId: data.plan.id } })} />

        <Card testID="crop-money" title={t('crop.projectionTitle')} speak={[cost ? t('crop.projectionCost', { cost }) : '', earningsLine].filter(Boolean).join('. ')}>
          {cost ? (
            <View className="flex-row flex-wrap items-center gap-2">
              <AppText weight="medium" testID="crop-money-cost">
                {t('crop.projectionCost', { cost })}
              </AppText>
              <Badge tone="weather" icon="information-outline" label={t('ui.estimate')} />
            </View>
          ) : null}
          {earningsLine ? (
            <AppText weight="medium" testID="crop-money-earnings">
              {earningsLine}
            </AppText>
          ) : null}
          <ExploreLink
            testID="crop-money-open"
            label={t('projection.open')}
            onPress={() => router.push({ pathname: '/projection/[planId]', params: { planId: data.plan.id, crop: data.cropName } })}
          />
        </Card>

        {mySuggestions.length ? <AppText variant="title">{t('projection.suggestionsTitle')}</AppText> : null}
        {mySuggestions.map((x) => (
          <SuggestionCard key={x.id} s={x} names={names} testID={`crop-suggestion-${x.kind}`} />
        ))}

        {/* A24: logs (§8.1–8.3). Feedback shows once the crop is harvested. */}
        <View className="gap-2">
          {(data.plan.status === 'harvested'
            ? (['feedback'] as const)
            : (['action', 'problem', 'harvest'] as const)
          ).map((k) => (
            <BigButton
              key={k}
              testID={`crop-log-${k}`}
              label={t(`log.open_${k}`)}
              icon={k === 'action' ? 'clipboard-check-outline' : k === 'problem' ? 'alert-circle-outline' : k === 'harvest' ? 'basket-outline' : 'message-star-outline'}
              variant="secondary"
              onPress={() => router.push({ pathname: '/log/[planId]', params: { planId: data.plan.id, kind: k, crop: data.cropName } })}
            />
          ))}
          {data.plan.status === 'harvested' ? (
            <BigButton
              testID="crop-next-season"
              label={t('next.title')}
              icon="calendar-arrow-right"
              onPress={() => router.push({ pathname: '/plan/next/[plotId]', params: { plotId: data.plan.plotId } })}
            />
          ) : null}
        </View>
        <BigButton testID="crop-back" label={t('crop.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
