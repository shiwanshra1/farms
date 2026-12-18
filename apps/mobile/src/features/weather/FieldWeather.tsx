import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { fallbackChain } from '@anvaddya/i18n';
import { cropRiskDays, topRisk, type ContentBundle, type CropDayRisk, type DaySummary, type HomeDoc, type RiskLevel } from '@anvaddya/shared';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Icon, Skeleton, tap, type BadgeTone, type IconName } from '@/components';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { dayMonth } from '@/features/mandi/price';
import { istToday } from '@/features/plan/plan';
import { THREAT_ICON, weatherIcon } from '@/features/today/today';
import { loadPlotWeather, type PlotWeather } from './plotWeather';

export interface FieldCrop {
  planId: string;
  name: string;
  sowDate?: string;
  variantId?: string;
}

const LEVEL: Record<RiskLevel, { tone: BadgeTone; icon: IconName }> = {
  low: { tone: 'success', icon: 'check-circle-outline' },
  medium: { tone: 'todo', icon: 'alert-outline' },
  high: { tone: 'danger', icon: 'alert' },
};

/** Per-crop risk days from the bundle (stages + playbooks); empty when the variant is unknown. */
export function risksFor(crop: FieldCrop, days: DaySummary[], bundle: Pick<ContentBundle, 'variants' | 'playbooks'>): CropDayRisk[] {
  const v = bundle.variants.find((x) => x.id === crop.variantId);
  if (!v || !crop.sowDate) return [];
  return cropRiskDays(days, { sowDate: crop.sowDate, stages: v.stages }, bundle.playbooks);
}

/**
 * A20 (PHASE_2_SPEC §4.2): "Weather and risk" on Crop detail (`mode: 'crop'`, one crop) and Plot
 * detail (`mode: 'plot'`, every running crop). 10-day strip, per-day risk word + icon (never colour
 * alone), the top risk with what to do, Book help and Listen. Reads: 0 when the plot shares the home
 * cell, else 1 (see loadPlotWeather). Risk math on the device.
 */
export function FieldWeather({ mode, cell, home, homeLoading, crops, testID }: { mode: 'crop' | 'plot'; cell?: string; home: HomeDoc | null; homeLoading: boolean; crops: FieldCrop[]; testID: string }) {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const [weather, setWeather] = useState<PlotWeather | null>(null);
  const [bundle, setBundle] = useState<ContentBundle | null>(null);
  const today = istToday();

  useEffect(() => {
    if (homeLoading) return;
    let live = true;
    void Promise.all([loadPlotWeather(cell, home, today), loadContent()]).then(
      ([w, c]) => {
        if (!live) return;
        setWeather(w);
        setBundle(c.bundle);
      },
      () => live && setWeather({ days: [], source: 'cell', offline: true }),
    );
    return () => {
      live = false;
    };
    // The home doc's days only matter when the plot shares its cell; its identity changes on every snapshot.
  }, [cell, homeLoading, home?.weather.cell, home?.weather.days[0]?.date, today]);

  const title = t(mode === 'crop' ? 'fieldWeather.titleCrop' : 'fieldWeather.titlePlot');
  if (!weather || (!bundle && weather.days.length)) {
    return (
      <Card title={title} testID={testID}>
        <Skeleton />
      </Card>
    );
  }
  const days = weather.days;
  const dayLabel = (date: string) => (date === today ? t('today.todayShort') : dayMonth(t, date));
  const perCrop = bundle ? crops.map((c) => ({ crop: c, risks: risksFor(c, days, bundle) })) : [];
  const main = mode === 'crop' ? perCrop[0] : undefined;
  const byDate = new Map((main?.risks ?? []).map((r) => [r.date, r]));
  const stageName = (key: string | undefined) => {
    const v = bundle?.variants.find((x) => x.id === main?.crop.variantId);
    const s = v?.stages.find((x) => x.key === key);
    return s ? localName(s.name, chain) : '';
  };
  const top = main ? topRisk(main.risks) : undefined;
  const topLine = top
    ? t(stageName(top.stageKey) ? 'fieldWeather.topLine' : 'fieldWeather.topLineNoStage', {
        threat: t(`weather.threat.${top.threat}`),
        day: dayLabel(top.date),
        stage: stageName(top.stageKey),
        level: t(`fieldWeather.level.${top.level}`),
      })
    : '';
  const steps =
    top && bundle
      ? bundle.playbooks
          .filter((p) => p.threat === top.threat && (!p.stageKeys?.length || (top.stageKey && p.stageKeys.includes(top.stageKey))))
          .flatMap((p) => p.steps)
          .map((s) => localName(s, chain))
          .filter((s, i, all) => all.indexOf(s) === i)
      : [];
  const cropLines = perCrop.map(({ crop, risks }) => {
    const r = topRisk(risks);
    return {
      crop,
      top: r,
      line: r
        ? t('fieldWeather.cropRow', { crop: crop.name, level: t(`fieldWeather.level.${r.level}`), threat: t(`weather.threat.${r.threat}`), day: dayLabel(r.date) })
        : t('fieldWeather.cropRowCalm', { crop: crop.name }),
    };
  });
  const speak = [
    title,
    weather.offline ? t('fieldWeather.offline') : '',
    mode === 'crop' ? topLine || (days.length ? t('fieldWeather.calm') : '') : cropLines.map((l) => l.line).join('. '),
    ...steps,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <Card title={title} speak={speak} testID={testID}>
      {weather.offline ? (
        <View className="flex-row items-center gap-2" testID={`${testID}-offline`}>
          <Icon name="cloud-off-outline" size={20} color={color.inkSubtle} />
          <AppText variant="caption" tone="muted">
            {t('fieldWeather.offline')}
          </AppText>
        </View>
      ) : null}
      {!days.length ? (
        <AppText tone="muted" testID={`${testID}-none`}>
          {t('weather.none')}
        </AppText>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" testID={`${testID}-days`}>
          {days.map((d) => {
            // Only risky days are marked (spec: "risk days marked"); calm days stay plain.
            const r = byDate.get(d.date)?.level === 'low' ? undefined : byDate.get(d.date);
            const flagged = mode === 'plot' && perCrop.some((p) => p.risks.find((x) => x.date === d.date && x.level !== 'low'));
            const temps = t('today.tempRange', { min: Math.round(d.tMinC), max: Math.round(d.tMaxC) });
            const rain = t('today.rainMm', { mm: Math.round(d.rainMm) });
            const wind = t('weather.wind', { kmh: Math.round(d.windKmh) });
            const riskWord = r ? `${t('fieldWeather.riskLabel')}: ${t(`fieldWeather.level.${r.level}`)}` : flagged ? t('weather.risk') : '';
            return (
              <View
                key={d.date}
                testID={`${testID}-day-${d.date}`}
                accessible
                accessibilityLabel={[dayLabel(d.date), temps, rain, wind, riskWord].filter(Boolean).join(', ')}
                className="min-w-[112px] items-center gap-1 rounded-tile border border-border bg-surface p-2"
              >
                <AppText weight="medium">{dayLabel(d.date)}</AppText>
                <Icon name={weatherIcon(d.symbol)} size={28} color={color.primary} />
                <AppText variant="caption">{temps}</AppText>
                <AppText variant="caption" tone="muted">
                  {rain}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {wind}
                </AppText>
                {r ? (
                  <Badge testID={`${testID}-day-${d.date}-risk-${r.level}`} tone={LEVEL[r.level].tone} icon={r.threat ? THREAT_ICON[r.threat] : LEVEL[r.level].icon} label={t(`fieldWeather.level.${r.level}`)} />
                ) : flagged ? (
                  <Badge testID={`${testID}-day-${d.date}-risk`} tone="danger" icon="alert" label={t('weather.risk')} />
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}

      {mode === 'crop' && days.length ? (
        top ? (
          <View className="gap-2">
            <View className="flex-row items-center gap-2">
              <Badge tone={LEVEL[top.level].tone} icon={LEVEL[top.level].icon} label={t(`fieldWeather.level.${top.level}`)} />
              <AppText weight="bold" className="flex-1" testID={`${testID}-top`}>
                {topLine}
              </AppText>
            </View>
            {steps.length ? (
              <View className="gap-1" testID={`${testID}-steps`}>
                <AppText weight="medium">{t('fieldWeather.whatToDo')}</AppText>
                {steps.map((s, i) => (
                  <AppText key={s}>{`${i + 1}. ${s}`}</AppText>
                ))}
              </View>
            ) : null}
            <BigButton
              testID={`${testID}-book`}
              label={t('fieldWeather.bookHelp')}
              icon="account-hard-hat"
              variant="secondary"
              onPress={() => router.push({ pathname: '/request', params: { type: 'expert_visit' } })}
            />
          </View>
        ) : (
          <AppText testID={`${testID}-calm`}>{t('fieldWeather.calm')}</AppText>
        )
      ) : null}

      {mode === 'plot' && days.length
        ? cropLines.map(({ crop, top: r, line }) => (
            <Pressable
              key={crop.planId}
              testID={`${testID}-crop-${crop.planId}`}
              accessibilityRole="button"
              accessibilityLabel={line}
              onPress={() => router.push({ pathname: '/crop/[planId]', params: { planId: crop.planId } })}
              style={tap}
              className="flex-row items-center gap-3 rounded-tile border border-border p-3"
            >
              <Badge tone={LEVEL[r?.level ?? 'low'].tone} icon={LEVEL[r?.level ?? 'low'].icon} label={t(`fieldWeather.level.${r?.level ?? 'low'}`)} />
              <AppText className="flex-1">{line}</AppText>
              <Icon name="chevron-right" size={24} color={color.inkSubtle} />
            </Pressable>
          ))
        : null}
    </Card>
  );
}

