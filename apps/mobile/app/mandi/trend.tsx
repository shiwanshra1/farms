import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type ContentBundle } from '@anvaddya/shared';
import { color } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { loadTrend, MandiError, type TrendRes } from '@/features/mandi/api';
import { chartLayout } from '@/features/mandi/chart';

const rs = (n: number) => formatINR(Math.round(n)).replace('₹', '');
const W = 320;
const H = 160;

/**
 * F32 Price trend: monthly medians for the last 3 years at one mandi, this month's expected range
 * (same month in past years) and the recent direction, with a "not a promise" note. Worker (D1) only.
 */
export default function TrendScreen() {
  const { market = '', crop = '' } = useLocalSearchParams<{ market: string; crop: string }>();
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const [bundle, setBundle] = useState<ContentBundle | null>(null);
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ok'; data: TrendRes } | { kind: 'error'; error: 'unknown' | 'failed' }>({ kind: 'loading' });

  useEffect(() => void loadContent().then((c) => setBundle(c.bundle), () => undefined), []);
  const load = useCallback(() => {
    setState({ kind: 'loading' });
    loadTrend(market, crop).then(
      (data) => setState({ kind: 'ok', data }),
      (e: unknown) => setState({ kind: 'error', error: e instanceof MandiError ? e.kind : 'failed' }),
    );
  }, [market, crop]);
  useEffect(load, [load]);

  const c = bundle?.crops.find((x) => x.id === crop);
  const cropName = c ? localName(c.name, chain) : crop;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="trend" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('trend.title', { crop: cropName, mandi: market })}</AppText>
        {state.kind === 'loading' ? (
          <Skeleton />
        ) : state.kind === 'error' ? (
          state.error === 'unknown' ? (
            <EmptyState testID="trend-no-crop" icon="basket-off-outline" title={cropName} body={t('mandi.noCrop')} />
          ) : (
            <View className="gap-3">
              <AppText tone="danger" testID="trend-failed">
                {t('mandi.failed')}
              </AppText>
              <BigButton testID="trend-retry" label={t('mandi.retry')} icon="refresh" variant="secondary" onPress={load} />
            </View>
          )
        ) : !state.data.series.length ? (
          <EmptyState testID="trend-none" icon="chart-line-variant" title={cropName} body={t('trend.none')} />
        ) : (
          (() => {
            const d = state.data;
            const layout = chartLayout(d.series, d.expected, W, H);
            const chartLabel = t('trend.chartLabel', { count: d.series.length, min: rs(layout.min), max: rs(layout.max) });
            const expected = d.expected
              ? t('trend.expected', { low: rs(d.expected.low), high: rs(d.expected.high), median: rs(d.expected.median), years: d.expected.years })
              : t('trend.noExpected');
            const pct = d.changePct === null ? 0 : Math.abs(d.changePct);
            const direction = d.direction ? t(`trend.${d.direction}`, { pct }) : t('trend.noDirection');
            const thisMonth = d.expected?.month;
            return (
              <>
                <Card testID="trend-chart" title={t('trend.chartTitle')} speak={chartLabel}>
                  <View accessible accessibilityRole="image" accessibilityLabel={chartLabel}>
                    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
                      {layout.band ? <Rect testID="trend-band" x={0} y={layout.band.y} width={W} height={layout.band.h} fill={color.todoSoft} /> : null}
                      {layout.bars.map((b) => (
                        <Rect key={b.month} x={b.x} y={b.y} width={b.w} height={b.h} rx={1} fill={b.month === thisMonth ? color.todo : color.primary} />
                      ))}
                    </Svg>
                  </View>
                  <View className="flex-row justify-between">
                    <AppText variant="caption" tone="muted">
                      {d.series[0]!.month}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {d.series[d.series.length - 1]!.month}
                    </AppText>
                  </View>
                </Card>
                <Card testID="trend-expected" title={t('trend.expectedTitle')} speak={`${t('trend.expectedTitle')}. ${expected}. ${direction}. ${t('trend.note')}`}>
                  <AppText weight="medium">{expected}</AppText>
                  <Badge
                    testID="trend-direction"
                    tone={d.direction === 'up' ? 'success' : d.direction === 'down' ? 'danger' : 'weather'}
                    icon={d.direction === 'up' ? 'arrow-up-bold' : d.direction === 'down' ? 'arrow-down-bold' : 'minus'}
                    label={direction}
                  />
                  <AppText tone="muted" testID="trend-note">
                    {t('trend.note')}
                  </AppText>
                </Card>
              </>
            );
          })()
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
