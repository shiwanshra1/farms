import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type Combo, type RankedCrop } from '@anvaddya/shared';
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
import {
  PLAN_TABS,
  betterRows,
  cards,
  comboParams,
  harvestMonth,
  planState,
  reasonKeys,
  type PlanTab,
} from '@/features/plan/plan';
import { usePlan } from '@/features/plan/usePlan';
import type { IconName } from '@/components';

const VERDICT: Record<RankedCrop['verdict'], { tone: BadgeTone; icon: IconName }> = {
  recommended: { tone: 'success', icon: 'star' },
  good_backup: { tone: 'neutral', icon: 'thumb-up-outline' },
  good_add_on: { tone: 'neutral', icon: 'plus-circle-outline' },
  avoid: { tone: 'danger', icon: 'alert-octagon-outline' },
};

const monthName = (ym: string, lang: string) => {
  try {
    return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString(lang, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return ym;
  }
};

/**
 * A22 (Phase 2 §7.1–7.4): optional "What are you planning?" before Ask, then four tabs: Best crops ·
 * Better than your choice · Quick crops · Combos. Same reads as before (the recommendation doc holds
 * all four lists): 1 read per recommendation of this plot; Ask is one API call.
 *
 * F15 Plan this season: Ask for a plan → pending → approved crop cards (fit, risk %, investment,
 * return, care, verdict, reasons) with Why this? · Compare · Select, then Start season.
 * Cost: the plot reads (as F13) + one read per recommendation of this plot; Ask is one API call.
 */
export default function PlanScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  // A25: Plan next season opens this with the crop picked (`named`) and the season's first day (`sow`).
  const { plotId, named: namedParam, sow } = useLocalSearchParams<{ plotId: string; named?: string; sow?: string }>();
  const { data, failed, reload, user } = usePlan(plotId);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [tab, setTab] = useState<PlanTab>('best');
  const [named, setNamed] = useState<string | null>(namedParam || null);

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
      const args: [string?, string?] = sow ? [named ?? undefined, sow] : named ? [named] : [];
      await requestPlan(user, data.plot.id, ...args);
      await reload();
    } catch {
      setProblem(t('plan.askFailed'));
    } finally {
      setAsking(false);
    }
  };

  const go = (
    pathname: '/plan/compare' | '/plan/start',
    variants: string[],
    shares?: string,
    comboId?: string,
  ) =>
    router.push({
      pathname,
      params: {
        plotId: data.plot.id,
        rec: data.rec!.id,
        v: variants.join(','),
        ...(shares ? { s: shares } : {}),
        ...(comboId ? { c: comboId } : {}),
      },
    });
  const duration = (variantId: string) =>
    (data.bundle.variants ?? []).find((x) => x.id === variantId)?.durationDays;
  const regionCrops = [
    ...new Set(
      (data.bundle.variants ?? [])
        .filter((x) => x.agroRegionId === data.plot.agroRegionId)
        .map((x) => x.cropId),
    ),
  ];
  const ready = !!data.rec && state === 'ready';
  const better = ready ? betterRows(data.rec!) : [];
  const quick = ready ? (data.rec!.quick ?? []) : [];
  const combos: Combo[] = ready ? (data.rec!.combos ?? []) : [];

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
          <Card title={t('plan.planning')} speak={t('plan.planning')}>
            {sow ? (
              <AppText weight="medium" testID="plan-sow">
                {t('next.seasonFrom', { date: sow })}
              </AppText>
            ) : null}
            <ChoiceRow
              testID="plan-named-none"
              label={t('plan.suggestForMe')}
              selected={named === null}
              onPress={() => setNamed(null)}
            />
            {regionCrops.map((id) => (
              <ChoiceRow
                key={id}
                testID={`plan-named-${id}`}
                label={cropName(id)}
                selected={named === id}
                onPress={() => setNamed(id)}
              />
            ))}
          </Card>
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

        {ready ? (
          <View className="gap-2" accessibilityRole="tablist" testID="plan-tabs">
            {PLAN_TABS.map((k) => (
              <ChoiceRow
                key={k}
                testID={`plan-tab-${k}`}
                label={t(`plan.tab_${k}`)}
                selected={tab === k}
                onPress={() => setTab(k)}
              />
            ))}
          </View>
        ) : null}

        {tab === 'better' && ready ? (
          better.length ? (
            data.rec!.named ? (
              <AppText testID="plan-your-choice">
                {t('plan.yourChoice', { crop: cropName(data.rec!.named) })}
              </AppText>
            ) : null
          ) : (
            <AppText tone="muted" testID="plan-better-empty">
              {data.rec!.named ? t('plan.betterNone') : t('plan.betterEmpty')}
            </AppText>
          )
        ) : null}
        {tab === 'quick' && ready && !quick.length ? (
          <AppText tone="muted" testID="plan-quick-empty">
            {t('plan.quickEmpty')}
          </AppText>
        ) : null}
        {tab === 'combos' && ready && !combos.length ? (
          <AppText tone="muted" testID="plan-combos-empty">
            {t('plan.combosEmpty')}
          </AppText>
        ) : null}

        {(tab === 'best'
          ? list.map((c) => ({ c, extra: [] as string[] }))
          : tab === 'better'
            ? better.map((b) => ({
                c: b.crop,
                extra: [t('plan.gain', { amount: formatINR(b.gainPerAcre) })],
              }))
            : tab === 'quick'
              ? quick.map((q) => ({
                  c: q as RankedCrop,
                  extra:
                    q.fitsFrom && q.fitsTo
                      ? [t('plan.quickFits', { from: q.fitsFrom, to: q.fitsTo })]
                      : [],
                }))
              : []
        ).map(({ c, extra }) => {
          const v = VERDICT[c.verdict];
          const reasons = reasonKeys(c.reasons).map((k) => t(k));
          const name = cropName(c.cropId);
          const facts = [
            `${t('plan.fit')}: ${t(`plan.level_${c.fit}`)}`,
            `${t('plan.risk')}: ${t('plan.riskPct', { pct: c.riskPct })}`,
            `${t('plan.investment')}: ${t('plan.perAcre', { amount: formatINR(c.investmentPerAcre) })}`,
            `${t('plan.return')}: ${t('plan.perAcre', { amount: formatINR(c.returnPerAcre) })}`,
            `${t('plan.care')}: ${t(`plan.level_${c.careLevel}`)}`,
            ...(() => {
              const m = data.rec
                ? harvestMonth(data.rec.targetSowDate, duration(c.variantId))
                : null;
              return m
                ? [`${t('plan.harvest')}: ${t('plan.harvestIn', { month: monthName(m, lang) })}`]
                : [];
            })(),
            ...extra,
          ];
          return (
            <Card
              key={`${tab}-${c.variantId}`}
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

        {tab === 'combos'
          ? combos.map((cb) => {
              const parts = cb.items.map((i) => {
                const r = data.rec!.ranked.find((x) => x.variantId === i.variantId);
                return t('plan.comboShare', {
                  crop: r ? cropName(r.cropId) : i.variantId,
                  pct: Math.round(i.share * 100),
                });
              });
              const stock = (cb.livestock ?? []).map((id) => {
                const l = data.bundle.livestock?.find((x) => x.id === id);
                return l ? localName(l.name, chain) : id;
              });
              const reasons = cb.reasons.map((r) => t(`plan.reason_${r}`));
              const facts = [
                parts.join(' + '),
                `${t('plan.risk')}: ${t('plan.riskPct', { pct: cb.totals.riskPct })}`,
                `${t('plan.comboInvestment')}: ${formatINR(cb.totals.investmentRs)}`,
                `${t('plan.comboProfit')}: ${t('plan.comboProfitRange', {
                  low: formatINR(cb.totals.profitRs.low),
                  high: formatINR(cb.totals.profitRs.high),
                })}`,
                ...(stock.length ? [t('plan.comboLivestock', { names: stock.join(', ') })] : []),
              ];
              const title = t('plan.comboTitle', { label: cb.label });
              const { v, s: sh, c: comboId } = comboParams(cb);
              return (
                <Card
                  key={cb.id}
                  testID={`combo-${cb.id}`}
                  title={title}
                  speak={`${title}. ${facts.join('. ')}. ${reasons.join(' ')}`}
                >
                  {facts.map((f, i) => (
                    <AppText key={i} testID={`combo-${cb.id}-fact-${i}`}>
                      {f}
                    </AppText>
                  ))}
                  {reasons.length ? <AppText tone="muted">{reasons.join(' ')}</AppText> : null}
                  <View className="flex-row items-center justify-end">
                    <SpeakerButton
                      testID={`combo-${cb.id}-listen`}
                      text={`${title}. ${facts.join('. ')}`}
                    />
                  </View>
                  <BigButton
                    testID={`combo-${cb.id}-select`}
                    label={t('plan.selectCombo')}
                    icon="sprout"
                    onPress={() => go('/plan/start', v.split(','), sh, comboId)}
                  />
                </Card>
              );
            })
          : null}

        {state === 'ready' && tab !== 'combos' ? (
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
