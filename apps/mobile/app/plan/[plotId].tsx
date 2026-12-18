import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type RankedCrop } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import {
  AppText,
  Badge,
  BigButton,
  Card,
  ChoiceRow,
  OfflineBanner,
  Skeleton,
  SpeakerButton,
  type BadgeTone,
} from '@/components';
import { istDay } from '@/features/plan/rescore';
import { localName, toggle } from '@/features/farm/farm';
import { requestPlan } from '@/features/plan/api';
import { cards, planState, reasonKeys } from '@/features/plan/plan';
import { usePlan } from '@/features/plan/usePlan';
import type { IconName } from '@/components';

const VERDICT: Record<RankedCrop['verdict'], { tone: BadgeTone; icon: IconName }> = {
  recommended: { tone: 'success', icon: 'star' },
  good_backup: { tone: 'neutral', icon: 'thumb-up-outline' },
  good_add_on: { tone: 'neutral', icon: 'plus-circle-outline' },
  avoid: { tone: 'danger', icon: 'alert-octagon-outline' },
};

/**
 * F15 Plan this season: Ask for a plan → pending → approved crop cards (fit, risk %, investment,
 * return, care, verdict, reasons) with Why this? · Compare · Select, then Start season.
 * Cost: the plot reads (as F13) + one read per recommendation of this plot; Ask is one API call.
 */
export default function PlanScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { plotId } = useLocalSearchParams<{ plotId: string }>();
  const { data, failed, reload, user } = usePlan(plotId);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (failed) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText tone="danger" testID="plan-failed">
          {t('plots.loadFailed')}
        </AppText>
        <BigButton
          testID="plan-retry"
          label={t('common.retry')}
          icon="refresh"
          variant="secondary"
          onPress={reload}
        />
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

  const state = planState(data.rec);
  const cropName = (cropId: string) => {
    const c = data.bundle.crops.find((x) => x.id === cropId);
    return c ? localName(c.name, chain) : cropId;
  };

  const ask = async () => {
    if (!user) return;
    setAsking(true);
    setProblem(null);
    try {
      await requestPlan(user, data.plot.id);
      await reload();
    } catch {
      setProblem(t('plan.askFailed'));
    } finally {
      setAsking(false);
    }
  };

  const go = (pathname: '/plan/compare' | '/plan/start', variants: string[]) =>
    router.push({
      pathname,
      params: { plotId: data.plot.id, rec: data.rec!.id, v: variants.join(',') },
    });

  const list = data.rec && state === 'ready' ? cards(data.rec) : [];
  const mixLine =
    data.rec && state === 'ready' && data.rec.mix.length
      ? t('plan.mix', {
          mix: data.rec.mix
            .map((m) => {
              const c = data.rec!.ranked.find((r) => r.variantId === m.variantId);
              return `${c ? cropName(c.cropId) : m.variantId} ${Math.round(m.share * 100)}%`;
            })
            .join(', '),
        })
      : null;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="plan" contentContainerClassName="gap-5 p-4 pb-12">
        <OfflineBanner />
        <Card title={t('plan.title')} speak={`${t('plan.title')}. ${data.plot.name}.`}>
          <AppText weight="medium">{data.plot.name}</AppText>
          {state === 'none' ? <AppText tone="muted">{t('plan.noneHint')}</AppText> : null}
          {state === 'pending' ? (
            <View testID="plan-pending" className="gap-1">
              <AppText weight="medium">{t('plan.pending')}</AppText>
              <AppText tone="muted">{t('plan.pendingHint')}</AppText>
            </View>
          ) : null}
          {state === 'rejected' ? (
            <AppText tone="danger" testID="plan-rejected">
              {t('plan.rejected')}
            </AppText>
          ) : null}
          {mixLine ? <AppText testID="plan-mix">{mixLine}</AppText> : null}
          {state === 'ready' ? <AppText tone="muted">{t('plan.startHint')}</AppText> : null}
          {data.rec && state === 'ready' ? (
            <AppText tone="muted" testID="plan-made-on">
              {t('plan.madeOn', { date: istDay(data.rec.createdMs) })}
            </AppText>
          ) : null}
        </Card>

        {problem ? (
          <AppText tone="danger" testID="plan-problem">
            {problem}
          </AppText>
        ) : null}
        {state === 'none' || state === 'rejected' ? (
          <BigButton
            testID="plan-ask"
            label={
              asking ? t('plan.asking') : state === 'none' ? t('plan.ask') : t('plan.askAgain')
            }
            icon="sprout"
            loading={asking}
            disabled={asking}
            onPress={ask}
          />
        ) : null}
        {state === 'pending' ? (
          <BigButton
            testID="plan-refresh"
            label={t('plan.refresh')}
            icon="refresh"
            variant="secondary"
            onPress={reload}
          />
        ) : null}

        {list.map((c) => {
          const v = VERDICT[c.verdict];
          const reasons = reasonKeys(c.reasons).map((k) => t(k));
          const name = cropName(c.cropId);
          const facts = [
            `${t('plan.fit')}: ${t(`plan.level_${c.fit}`)}`,
            `${t('plan.risk')}: ${t('plan.riskPct', { pct: c.riskPct })}`,
            `${t('plan.investment')}: ${t('plan.perAcre', { amount: formatINR(c.investmentPerAcre) })}`,
            `${t('plan.return')}: ${t('plan.perAcre', { amount: formatINR(c.returnPerAcre) })}`,
            `${t('plan.care')}: ${t(`plan.level_${c.careLevel}`)}`,
          ];
          return (
            <Card
              key={c.variantId}
              testID={`crop-${c.variantId}`}
              title={name}
              speak={`${name}. ${t(`plan.verdict_${c.verdict}`)}. ${facts.join('. ')}. ${reasons.join(' ')}`}
            >
              <Badge
                testID={`crop-${c.variantId}-verdict`}
                tone={v.tone}
                icon={v.icon}
                label={t(`plan.verdict_${c.verdict}`)}
              />
              {facts.map((f, i) => (
                <AppText key={i} testID={`crop-${c.variantId}-fact-${i}`}>
                  {f}
                </AppText>
              ))}
              <AppText tone="muted" testID={`crop-${c.variantId}-why`}>
                {reasons.slice(0, 2).join(' ')}
              </AppText>
              <View className="flex-row items-center justify-between">
                <AppText weight="medium">{t('plan.whyThis')}</AppText>
                <SpeakerButton
                  testID={`crop-${c.variantId}-listen`}
                  text={`${name}. ${reasons.join(' ')}`}
                />
              </View>
              <ChoiceRow
                kind="checkbox"
                testID={`crop-${c.variantId}-compare`}
                label={compare.includes(c.variantId) ? t('plan.inCompare') : t('plan.compare')}
                selected={compare.includes(c.variantId)}
                onPress={() =>
                  setCompare((all) =>
                    all.includes(c.variantId) || all.length < 3 ? toggle(all, c.variantId) : all,
                  )
                }
              />
              {c.verdict !== 'avoid' ? (
                <ChoiceRow
                  kind="checkbox"
                  testID={`crop-${c.variantId}-select`}
                  label={chosen.includes(c.variantId) ? t('plan.selected') : t('plan.select')}
                  selected={chosen.includes(c.variantId)}
                  onPress={() =>
                    setChosen((all) =>
                      all.includes(c.variantId) || all.length < 3 ? toggle(all, c.variantId) : all,
                    )
                  }
                />
              ) : null}
            </Card>
          );
        })}

        {state === 'ready' ? (
          <View className="gap-3">
            {compare.length >= 2 ? (
              <BigButton
                testID="plan-compare"
                label={t('plan.compareN', { count: compare.length })}
                icon="compare-horizontal"
                variant="secondary"
                onPress={() => go('/plan/compare', compare)}
              />
            ) : (
              <AppText tone="muted">{t('plan.compareHint')}</AppText>
            )}
            <BigButton
              testID="plan-start"
              label={t('plan.startSeason')}
              icon="sprout"
              disabled={!chosen.length}
              onPress={() => go('/plan/start', chosen)}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
