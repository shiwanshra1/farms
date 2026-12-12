import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type RankedCrop } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, Skeleton } from '@/components';
import { localName } from '@/features/farm/farm';
import { usePlan } from '@/features/plan/usePlan';

/** F16 Compare crops: 2–3 crops side by side. Cost: as F15 (served from cache). */
export default function CompareScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { plotId, v } = useLocalSearchParams<{ plotId: string; rec: string; v: string }>();
  const { data, reload } = usePlan(plotId);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  if (!data?.rec) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }
  const ids = (v ?? '').split(',').filter(Boolean);
  const crops = ids.flatMap((id) => data.rec!.ranked.filter((r) => r.variantId === id));
  const name = (c: RankedCrop) => {
    const info = data.bundle.crops.find((x) => x.id === c.cropId);
    return info ? localName(info.name, chain) : c.cropId;
  };
  const rows: [string, (c: RankedCrop) => string][] = [
    [t('plan.fit'), (c) => t(`plan.level_${c.fit}`)],
    [t('plan.risk'), (c) => t('plan.riskPct', { pct: c.riskPct })],
    [t('plan.investment'), (c) => t('plan.perAcre', { amount: formatINR(c.investmentPerAcre) })],
    [t('plan.return'), (c) => t('plan.perAcre', { amount: formatINR(c.returnPerAcre) })],
    [t('plan.care'), (c) => t(`plan.level_${c.careLevel}`)],
    ['', (c) => t(`plan.verdict_${c.verdict}`)],
  ];
  const speak = crops.map((c) => `${name(c)}: ${rows.map(([label, f]) => `${label} ${f(c)}`).join(', ')}`).join('. ');

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="compare" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={t('plan.compareTitle')} speak={speak}>
          <View className="flex-row gap-2">
            {crops.map((c) => (
              <View key={c.variantId} className="flex-1 gap-2" testID={`compare-${c.variantId}`}>
                <AppText weight="bold">{name(c)}</AppText>
                {rows.map(([label, f], i) => (
                  <View key={i}>
                    {label ? (
                      <AppText variant="caption" tone="muted">
                        {label}
                      </AppText>
                    ) : null}
                    <AppText testID={`compare-${c.variantId}-${i}`}>{f(c)}</AppText>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </Card>
        <BigButton testID="compare-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}
