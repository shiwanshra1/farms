import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { formatINR, mixTotals } from '@anvaddya/shared';
import { AppText, BigButton, Card, OfflineBanner, Skeleton, TextField } from '@/components';
import { localName } from '@/features/farm/farm';
import { saveCropPlans } from '@/features/plan/api';
import {
  AREA_STEP,
  addDays,
  adjustArea,
  cropPlanDocs,
  istToday,
  splitArea,
} from '@/features/plan/plan';
import { usePlan } from '@/features/plan/usePlan';
import { istDay, ownCosts, rescore } from '@/features/plan/rescore';
import { requestHomeRebuild } from '@/features/home/api';
import { requestReminderSync } from '@/features/alerts/RemindersSync';

const SAVE_WAIT_MS = 2500;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * F17 Start season: sowing date (default today) and the area split, which always sums to the
 * plot; Start creates one active crop plan per crop. Cost: one write per crop, in one batch.
 * M7: the totals for the split and the farmer's own costs are worked out on the phone (same engine
 * as the Worker, from the plan's stored inputs and the cached bundle), so they change at once and
 * also without internet. 0 extra reads.
 */
export default function StartScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const {
    plotId,
    rec: recId,
    v,
    s: shareParam,
  } = useLocalSearchParams<{ plotId: string; rec: string; v: string; s?: string }>();
  const { data, reload } = usePlan(plotId);
  const [sowDate, setSowDate] = useState(istToday());
  const [areas, setAreas] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [costs, setCosts] = useState<Record<string, string>>({});

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const ids = (v ?? '').split(',').filter(Boolean);
  const picks = data?.rec
    ? ids.flatMap((id) => data.rec!.ranked.filter((r) => r.variantId === id))
    : [];
  const total = data ? r2(data.plot.areaAcres) : 0;

  // First split: the suggested mix's shares for these crops, else their scores.
  useEffect(() => {
    if (!data?.rec || areas || !picks.length) return;
    // A22: a combo passes its own split (`s`, same order as `v`).
    const given = (shareParam ?? '').split(',').map(Number);
    const shares = picks.map((p, i) =>
      given.length === picks.length && given[i]! > 0
        ? given[i]!
        : (data.rec!.mix.find((m) => m.variantId === p.variantId)?.share ??
          Math.max(1, p.score) / 100),
    );
    setAreas(splitArea(total, shares));
  }, [data, areas, picks, total, shareParam]);

  const mine = useMemo(() => ownCosts(costs), [costs]);
  const out = useMemo(
    () => (data?.rec ? rescore(data.rec, data.engine, mine) : null),
    [data, mine],
  );

  if (!data?.rec || !areas) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }
  const name = (cropId: string) => {
    const c = data.bundle.crops.find((x) => x.id === cropId);
    return c ? localName(c.name, chain) : cropId;
  };
  const today = istToday();
  const totals = out
    ? mixTotals(
        out,
        picks.map((p, i) => ({ variantId: p.variantId, areaAcres: areas[i]! })),
      )
    : null;
  const totalLines = totals
    ? [
        t('plan.totalInvestment', { amount: formatINR(totals.investmentRs) }),
        t('plan.totalProfit', {
          low: formatINR(totals.profitRs.low),
          high: formatINR(totals.profitRs.high),
          likely: formatINR(totals.profitRs.likely),
        }),
        t('plan.totalRisk', { pct: totals.riskPct }),
      ]
    : [];

  const start = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const plans = cropPlanDocs(
        data.plot.id,
        picks.map((p, i) => ({ cropId: p.cropId, variantId: p.variantId, areaAcres: areas[i]! })),
        sowDate,
        data.bundle.version,
        recId ?? data.rec!.id,
      );
      const write = saveCropPlans(data.farmerId, plans);
      write.then(
        () => requestHomeRebuild(data.farmerId),
        () => undefined,
      );
      const how = await Promise.race([
        write.then(() => 'synced' as const),
        new Promise<'queued'>((r) => setTimeout(() => r('queued'), SAVE_WAIT_MS)),
      ]);
      setMessage({ text: how === 'queued' ? t('plan.startedOffline') : t('plan.started') });
      requestReminderSync();
      setTimeout(
        () => router.replace({ pathname: '/farm/[plotId]', params: { plotId: data.plot.id } }),
        1200,
      );
    } catch {
      setMessage({ text: t('plan.startFailed'), bad: true });
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="start" contentContainerClassName="gap-5 p-4 pb-12">
        <OfflineBanner />
        <Card
          title={t('plan.startTitle')}
          speak={`${t('plan.startTitle')}. ${t('plan.sowDate')}: ${sowDate}.`}
        >
          <AppText weight="medium">{t('plan.sowDate')}</AppText>
          <AppText variant="title" testID="start-date">
            {sowDate}
          </AppText>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <BigButton
                testID="start-earlier"
                label={t('plan.earlier')}
                icon="chevron-left"
                variant="secondary"
                disabled={sowDate <= addDays(today, -30)}
                onPress={() => setSowDate(addDays(sowDate, -1))}
              />
            </View>
            <View className="flex-1">
              <BigButton
                testID="start-later"
                label={t('plan.later')}
                icon="chevron-right"
                variant="secondary"
                disabled={sowDate >= addDays(today, 60)}
                onPress={() => setSowDate(addDays(sowDate, 1))}
              />
            </View>
          </View>
        </Card>

        {picks.map((p, i) => (
          <Card
            key={p.variantId}
            testID={`start-${p.variantId}`}
            title={name(p.cropId)}
            speak={`${name(p.cropId)}. ${t('plan.areaOf', { area: areas[i]!.toFixed(2), total: total.toFixed(2) })}`}
          >
            <AppText testID={`start-${p.variantId}-area`}>
              {t('plan.areaOf', { area: areas[i]!.toFixed(2), total: total.toFixed(2) })}
            </AppText>
            {picks.length > 1 ? (
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <BigButton
                    testID={`start-${p.variantId}-less`}
                    label={t('plan.less')}
                    icon="minus"
                    variant="secondary"
                    onPress={() => setAreas(adjustArea(areas, i, -AREA_STEP, total))}
                  />
                </View>
                <View className="flex-1">
                  <BigButton
                    testID={`start-${p.variantId}-more`}
                    label={t('plan.more')}
                    icon="plus"
                    variant="secondary"
                    onPress={() => setAreas(adjustArea(areas, i, AREA_STEP, total))}
                  />
                </View>
              </View>
            ) : null}
            {out ? (
              <TextField
                testID={`start-${p.variantId}-cost`}
                label={t('plan.myCost')}
                placeholder={t('plan.myCostHint', { amount: formatINR(p.investmentPerAcre) })}
                keyboardType="number-pad"
                maxLength={8}
                value={costs[p.variantId] ?? ''}
                onChangeText={(text) => setCosts({ ...costs, [p.variantId]: text })}
              />
            ) : null}
          </Card>
        ))}

        {totals ? (
          <Card
            testID="start-totals"
            title={t('plan.totals')}
            speak={`${t('plan.totals')}. ${totalLines.join('. ')}`}
          >
            {totalLines.map((line, i) => (
              <AppText key={i} testID={`start-total-${i}`}>
                {line}
              </AppText>
            ))}
            <AppText tone="muted" testID="start-made-on">
              {t('plan.madeOn', { date: istDay(data.rec.createdMs) })}
            </AppText>
          </Card>
        ) : null}

        {message ? (
          <AppText tone={message.bad ? 'danger' : 'ink'} testID="start-message">
            {message.text}
          </AppText>
        ) : null}
        <BigButton
          testID="start-go"
          label={t('plan.start')}
          icon="sprout"
          loading={saving}
          disabled={saving}
          onPress={start}
        />
        <BigButton
          testID="start-back"
          label={t('plan.back')}
          icon="arrow-left"
          variant="secondary"
          onPress={() => router.back()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
