import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { groupIndian, type CropProjection } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton, StatTile } from '@/components';
import { monthOf } from '@/features/mandi/price';
import { loadProjection, ProjectionError } from '@/features/projection/api';

type Load = { kind: 'loading' } | { kind: 'ok'; p: CropProjection } | { kind: 'error'; noPrice: boolean };

/** Signed rupees with Indian grouping: "-₹12,500" for a loss. */
const rs = (n: number) => `${n < 0 ? '-' : ''}₹${groupIndian(Math.abs(n))}`;

/**
 * H03 Projection (UX 1.1 §5.3): investment, output, income, profit, break-even, MSP, price at
 * harvest, best time to sell, cost breakdown. Ranges, never one number; an "Estimate" chip while
 * the values come from PLACEHOLDER content; "not a promise". 1 Worker call, cached 12 h on the phone.
 */
export default function ProjectionScreen() {
  const { planId, crop } = useLocalSearchParams<{ planId: string; crop?: string }>();
  const { t } = useT();
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const load = useCallback(() => {
    setState({ kind: 'loading' });
    loadProjection(planId).then(
      (p) => setState({ kind: 'ok', p }),
      (e: unknown) => setState({ kind: 'error', noPrice: e instanceof ProjectionError && e.kind === 'noPrice' }),
    );
  }, [planId]);
  useEffect(load, [load]);

  const range = (r: { low: number; high: number }) => `${rs(r.low)} – ${rs(r.high)}`;
  const tile = (label: string, value: string, testID: string) => (
    <View className="w-[48%]">
      <StatTile label={label} value={value} testID={testID} />
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="projection" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('projection.title', { crop: crop ?? '' })}</AppText>
        {state.kind === 'loading' ? (
          <Skeleton />
        ) : state.kind === 'error' ? (
          state.noPrice ? (
            <EmptyState testID="projection-no-price" icon="cash-remove" title={t('projection.title', { crop: crop ?? '' })} body={t('projection.noPrice')} />
          ) : (
            <View className="gap-3">
              <AppText tone="danger" testID="projection-failed">
                {t('projection.failed')}
              </AppText>
              <BigButton testID="projection-retry" label={t('mandi.retry')} icon="refresh" variant="secondary" onPress={load} />
            </View>
          )
        ) : (
          (() => {
            const p = state.p;
            const harvestMonth = monthOf(t, p.growth.harvestFrom);
            return (
              <>
                <View className="flex-row flex-wrap gap-2">
                  {p.placeholder ? <Badge testID="projection-estimate" label={t('projection.estimate')} tone="soon" icon="information-outline" /> : null}
                  <Badge testID="projection-confidence" label={t(`projection.confidence.${p.confidence}`)} tone="neutral" icon="gauge" />
                </View>
                <View className="flex-row flex-wrap gap-2" testID="projection-numbers">
                  {tile(t('projection.investment'), rs(p.investment.totalRs), 'projection-investment')}
                  {tile(t('projection.output'), t('projection.outputValue', { low: p.yieldQtl.low, high: p.yieldQtl.high }), 'projection-output')}
                  {tile(t('projection.income'), range(p.incomeRs), 'projection-income')}
                  {tile(t('projection.profit'), range(p.profitRs), 'projection-profit')}
                  {tile(t('projection.breakEven'), t('projection.perQtl', { rs: groupIndian(p.breakEvenRsPerQtl) }), 'projection-break-even')}
                  {p.mspRsPerQtl ? tile(t('projection.msp'), t('projection.perQtl', { rs: groupIndian(p.mspRsPerQtl) }), 'projection-msp') : null}
                </View>

                <Card
                  testID="projection-price"
                  title={t('projection.priceTitle', { month: harvestMonth })}
                  speak={`${t('projection.priceTitle', { month: harvestMonth })}. ${t('projection.chartSummary', { low: groupIndian(p.priceAtHarvest.low), high: groupIndian(p.priceAtHarvest.high) })}`}
                >
                  <AppText variant="title" weight="bold">
                    {t('projection.perQtl', { rs: groupIndian(p.priceAtHarvest.mid) })}
                  </AppText>
                  <AppText>{t('projection.range', { low: groupIndian(p.priceAtHarvest.low), high: groupIndian(p.priceAtHarvest.high) })}</AppText>
                  <AppText testID="projection-best-sell">
                    {p.bestSell ? t('projection.bestSell', { month: monthOf(t, p.bestSell.month), pct: Math.round(p.bestSell.extraPct) }) : t('projection.noBestSell')}
                  </AppText>
                </Card>

                <Card testID="projection-costs" title={t('projection.costsTitle')} speak={p.investment.items.map((i) => `${t(`projection.costItem.${i.item}`)} ${rs(i.rs)}`).join('. ')}>
                  {p.investment.items.map((i) => (
                    <View key={i.item} className="flex-row items-center justify-between gap-2" testID={`projection-cost-${i.item}`}>
                      <View className="flex-1">
                        <AppText weight="medium">{t(`projection.costItem.${i.item}`)}</AppText>
                        <AppText variant="caption" tone="muted">
                          {t(`projection.costSource.${i.source}`)}
                        </AppText>
                      </View>
                      <AppText weight="bold">{rs(i.rs)}</AppText>
                    </View>
                  ))}
                </Card>
              </>
            );
          })()
        )}
        <AppText tone="muted" testID="projection-note">
          {t('projection.note')}
        </AppText>
      </ScrollView>
    </SafeAreaView>
  );
}
