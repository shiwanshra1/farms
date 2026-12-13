import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  groupIndian,
  type MandiCompareRes,
  type MandiForecastRes,
  type MandiPrice,
} from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import {
  AppText,
  Badge,
  BigButton,
  Card,
  ChoiceRow,
  ForecastChart,
  IconWord,
  Skeleton,
} from '@/components';
import { loadCompare, loadForecast } from '@/features/mandi/api';
import { dayMonth, monthOf, riseSentence, shareText } from '@/features/mandi/price';

type Load<T> = { kind: 'loading' } | { kind: 'ok'; data: T } | { kind: 'error' };
type View_ = 'month' | 'day';

/**
 * M02 Crop price (UX 1.1 §5.5): today's price, the 1-year chart (12 months + 6-month band) or the
 * 90-day chart (+ 30-day "Estimate"), "When will prices rise?", other mandis in the district and the
 * best 3 in the state, Share on WhatsApp. Worker only: 0 Firestore reads.
 */
export default function CropPriceScreen() {
  const params = useLocalSearchParams<{
    commodity: string;
    name?: string;
    district: string;
    market?: string;
  }>();
  const { t } = useT();
  const name = params.name ?? params.commodity;
  const [view, setView] = useState<View_>('month');
  const [fc, setFc] = useState<Record<View_, Load<MandiForecastRes>>>({
    month: { kind: 'loading' },
    day: { kind: 'loading' },
  });
  const [cmp, setCmp] = useState<Load<MandiCompareRes>>({ kind: 'loading' });

  const load = useCallback(
    (v: View_) => {
      setFc((s) => ({ ...s, [v]: { kind: 'loading' } }));
      loadForecast(params.district, params.commodity, v, params.market).then(
        (data) => setFc((s) => ({ ...s, [v]: { kind: 'ok', data } })),
        () => setFc((s) => ({ ...s, [v]: { kind: 'error' } })),
      );
    },
    [params.district, params.commodity, params.market],
  );
  const loadCmp = useCallback(() => {
    setCmp({ kind: 'loading' });
    loadCompare(params.district, params.commodity).then(
      (data) => setCmp({ kind: 'ok', data }),
      () => setCmp({ kind: 'error' }),
    );
  }, [params.district, params.commodity]);
  useEffect(() => {
    load('month');
    loadCmp();
  }, [load, loadCmp]);
  // The 90-day view loads on first use.
  const dayStarted = useRef(false);
  const pick = (v: View_) => {
    setView(v);
    if (v === 'day' && !dayStarted.current) {
      dayStarted.current = true;
      load('day');
    }
  };

  const month = fc.month.kind === 'ok' ? fc.month.data : null;
  const current = fc[view];
  const districtPrices = cmp.kind === 'ok' ? cmp.data.district : [];
  const here: MandiPrice | undefined =
    districtPrices.find((p) => p.market === params.market) ?? districtPrices[0];
  const todayModal = here?.modal ?? month?.forecast?.lastPrice;
  const rise =
    month && todayModal !== undefined ? riseSentence(t, month.forecast, todayModal) : null;

  const chart = (res: MandiForecastRes, v: View_) => {
    const f = res.forecast;
    const best = f?.bestPeriod ? f.points.findIndex((p) => p.period === f.bestPeriod) : -1;
    const bestLabel = f?.bestPeriod
      ? t('price.best', {
          month: v === 'month' ? monthOf(t, f.bestPeriod) : dayMonth(t, f.bestPeriod),
        })
      : undefined;
    return (
      <ForecastChart
        testID={`price-chart-${v}`}
        history={res.history.map((h) => h.price)}
        forecast={f?.points ?? []}
        {...(best >= 0 ? { bestIndex: best } : {})}
        {...(bestLabel ? { bestLabel } : {})}
        {...(res.mspRsPerQtl
          ? {
              floor: {
                value: res.mspRsPerQtl,
                label: t('price.msp', { msp: groupIndian(res.mspRsPerQtl) }),
              },
            }
          : {})}
        summary={
          v === 'month'
            ? t('price.summaryYear', { months: res.history.length })
            : t('price.summary90', { days: res.history.length })
        }
      />
    );
  };

  const failed = (testID: string, retry: () => void) => (
    <View className="gap-3">
      <AppText tone="danger" testID={testID}>
        {t('price.failed')}
      </AppText>
      <BigButton
        testID={`${testID}-retry`}
        label={t('mandi.retry')}
        icon="refresh"
        variant="secondary"
        onPress={retry}
      />
    </View>
  );

  const priceCard = (p: MandiPrice & { districtLgd?: string }, prefix: string) => {
    const line = t('mandi.priceLine', { modal: groupIndian(p.modal) });
    const on = t('mandi.on', { date: dayMonth(t, p.date) });
    return (
      <Card
        key={`${prefix}-${p.market}`}
        testID={`${prefix}-${p.market}`}
        title={p.market}
        speak={[p.market, line, on].join('. ')}
      >
        <AppText weight="bold">{line}</AppText>
        <AppText tone="muted">{on}</AppText>
      </Card>
    );
  };

  const updated = here?.date ?? month?.forecast?.asOf;
  return (
    <SafeAreaView edges={['left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="price" contentContainerClassName="gap-4 p-4 pb-12">
        <View className="flex-row items-center justify-between gap-3">
          <AppText variant="headline" className="flex-1">
            {t('price.title', { crop: name })}
          </AppText>
          {/* U11: ask by voice for another crop's price or another screen. */}
          <IconWord
            testID="price-voice"
            icon="microphone-outline"
            word={t('voiceNav.title')}
            onPress={() => router.push('/voice')}
          />
        </View>

        {cmp.kind === 'loading' && fc.month.kind === 'loading' ? (
          <Skeleton />
        ) : here || todayModal !== undefined ? (
          <Card
            testID="price-today"
            title={t('price.today', { market: here?.market ?? params.market ?? '' })}
            speak={[
              name,
              here?.market,
              t('mandi.priceLine', { modal: groupIndian(todayModal ?? 0) }),
            ]
              .filter(Boolean)
              .join('. ')}
          >
            <AppText variant="headline" weight="bold">
              {t('mandi.priceLine', { modal: groupIndian(todayModal ?? 0) })}
            </AppText>
            {here ? (
              <AppText>
                {t('price.range', { min: groupIndian(here.min), max: groupIndian(here.max) })}
              </AppText>
            ) : null}
            {here ? (
              <AppText tone="muted">{t('price.on', { date: dayMonth(t, here.date) })}</AppText>
            ) : null}
            {here ? (
              <BigButton
                testID="price-share"
                label={t('price.share')}
                icon="whatsapp"
                variant="secondary"
                onPress={() =>
                  void Share.share({ message: shareText(t, name, here, month?.forecast) })
                }
              />
            ) : null}
          </Card>
        ) : null}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <ChoiceRow
              testID="price-view-month"
              label={t('price.oneYear')}
              selected={view === 'month'}
              onPress={() => pick('month')}
            />
          </View>
          <View className="flex-1">
            <ChoiceRow
              testID="price-view-day"
              label={t('price.days90')}
              selected={view === 'day'}
              onPress={() => pick('day')}
            />
          </View>
        </View>

        <Card
          testID="price-chart-card"
          title={view === 'month' ? t('price.chartYear') : t('price.chart90')}
        >
          {current.kind === 'loading' ? (
            <Skeleton />
          ) : current.kind === 'error' ? (
            failed('price-failed', () => load(view))
          ) : (
            <>
              {view === 'day' && current.data.forecast ? (
                <Badge
                  testID="price-estimate"
                  label={t('price.estimate')}
                  tone="weather"
                  icon="chart-bell-curve"
                />
              ) : null}
              {chart(current.data, view)}
              {view === 'month' && !current.data.forecast ? (
                <AppText testID="price-no-forecast" tone="muted">
                  {t('price.noForecast')}
                </AppText>
              ) : null}
              {view === 'month' && current.data.forecast ? (
                <AppText tone="muted" testID="price-years">
                  {current.data.forecast.basis === 'state' ? `${t('price.basisState')} ` : ''}
                  {t('price.years', { years: current.data.forecast.yearsUsed })}
                </AppText>
              ) : null}
            </>
          )}
        </Card>

        {month?.forecast ? (
          <Card
            testID="price-rise"
            title={t('price.riseTitle')}
            speak={[t('price.riseTitle'), rise?.main ?? t('price.noRise'), rise?.chance]
              .filter(Boolean)
              .join(' ')}
          >
            <AppText>{rise?.main ?? t('price.noRise')}</AppText>
            {rise?.chance ? <AppText tone="muted">{rise.chance}</AppText> : null}
          </Card>
        ) : null}

        <AppText variant="title">{t('price.nearby')}</AppText>
        {cmp.kind === 'loading' ? (
          <Skeleton />
        ) : cmp.kind === 'error' ? (
          failed('price-compare-failed', loadCmp)
        ) : (
          <>
            {cmp.data.district.filter((p) => p.market !== here?.market).length ? (
              cmp.data.district
                .filter((p) => p.market !== here?.market)
                .map((p) => priceCard(p, 'price-nearby'))
            ) : (
              <AppText tone="muted" testID="price-no-nearby">
                {t('price.noNearby')}
              </AppText>
            )}
            {cmp.data.stateTop.length ? (
              <AppText variant="title">{t('price.stateTop')}</AppText>
            ) : null}
            {cmp.data.stateTop.map((p) => priceCard(p, 'price-state'))}
          </>
        )}

        {updated ? (
          <AppText tone="muted" testID="price-source">
            {t('price.source', { date: dayMonth(t, updated) })}
          </AppText>
        ) : null}
        <AppText tone="muted" testID="price-note">
          {t('price.note')}
        </AppText>
      </ScrollView>
    </SafeAreaView>
  );
}
