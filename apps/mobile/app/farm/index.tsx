import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { formatArea } from '@/features/plots/draw';
import { PlotMap } from '@/features/plots/PlotMap';
import { usePlots } from '@/features/plots/usePlots';
import { localName } from '@/features/farm/farm';

/**
 * F13 Plots: a card per plot with a still map, area and running crops; Add plot · Open.
 * Cost: one read per plot + one per running crop plan (one query each), on every visit.
 */
export default function PlotsScreen() {
  const { t, lang } = useT();
  const { data, failed, reload } = usePlots();
  const chain = fallbackChain(lang);

  // Back from Add plot or an edit: show the new state.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const addPlot = () => router.push({ pathname: '/onboarding/land', params: { add: '1', count: String(data?.plots.length ?? 0) } });

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="plots" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={t('tabs.farm')} speak={`${t('tabs.farm')}. ${t('plots.hint')}`}>
          <AppText tone="muted">{t('plots.hint')}</AppText>
        </Card>
        {failed ? (
          <>
            <AppText tone="danger" testID="plots-failed">
              {t('plots.loadFailed')}
            </AppText>
            <BigButton testID="plots-retry" label={t('common.retry')} icon="refresh" variant="secondary" onPress={reload} />
          </>
        ) : !data ? (
          <Skeleton />
        ) : data.plots.length === 0 ? (
          <EmptyState testID="plots-empty" icon="map-marker-plus" title={t('plots.none')} />
        ) : (
          data.plots.map((p) => {
            const names = (data.crops[p.id] ?? []).map(({ cropId: id }) => {
              const c = data.cropInfo.find((x) => x.id === id);
              return c ? localName(c.name, chain) : id;
            });
            const area = t('land.area', { acres: formatArea(p.areaAcres), local: formatArea(p.areaLocal), unit: t(`land.unit_${p.localUnit}`) });
            const crops = names.length ? t('plots.crops', { crops: names.join(', ') }) : t('plots.noCrop');
            return (
              <Card key={p.id} testID={`plot-${p.id}`} title={p.name} speak={`${p.name}. ${area}. ${crops}`}>
                <PlotMap boundary={p.boundary} height={140} />
                <AppText weight="medium" testID={`plot-${p.id}-area`}>
                  {area}
                </AppText>
                <AppText tone="muted">{crops}</AppText>
                <View className="pt-2">
                  <BigButton
                    testID={`plot-${p.id}-open`}
                    label={t('plots.open')}
                    icon="chevron-right"
                    variant="secondary"
                    onPress={() => router.push({ pathname: '/farm/[plotId]', params: { plotId: p.id } })}
                  />
                </View>
              </Card>
            );
          })
        )}
        <BigButton testID="plots-add" label={t('plots.addPlot')} icon="map-marker-plus" onPress={addPlot} />
      </ScrollView>
    </SafeAreaView>
  );
}
