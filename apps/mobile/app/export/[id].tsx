import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { ExportProduct } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, EmptyState, Icon, Skeleton } from '@/components';
import { color } from '@/theme';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';

/** A32 product page (§9.4): benchmark checklist, buyers, trend, deals, supplying states, Talk to our team. 0 reads. */
export default function ExportProductScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<ExportProduct | null | undefined>(undefined);

  useEffect(() => {
    loadContent().then(
      (c) => setP(c.bundle.exports?.products.find((x) => x.id === id) ?? null),
      () => setP(null),
    );
  }, [id]);

  if (p === undefined) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  if (!p) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <EmptyState testID="export-product-missing" icon="earth-off" title={t('exportSec.title')} body={t('exportSec.none')} />
      </SafeAreaView>
    );
  }
  const name = localName(p.name, chain);
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="export-product" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {name}
        </AppText>
        <AppText tone="muted">{t('exportSec.hs', { code: p.hsCode })}</AppText>
        <Card title={t('exportSec.checklist')} speak={p.benchmarks.map((b) => localName(b.text, chain)).join('. ')} testID="export-checklist">
          {p.benchmarks.map((b, i) => (
            <View key={i} className="flex-row gap-3">
              <Icon name="checkbox-blank-outline" size={24} color={color.primary} />
              <View className="flex-1">
                <AppText weight="bold">{t(`exportSec.kind.${b.kind}`)}</AppText>
                <AppText>{localName(b.text, chain)}</AppText>
              </View>
            </View>
          ))}
        </Card>
        {p.importers.length ? (
          <Card title={t('exportSec.importers')} speak={p.importers.join(', ')} testID="export-importers">
            <AppText>{p.importers.join(', ')}</AppText>
          </Card>
        ) : null}
        {p.valueTrend.length ? (
          <Card title={t('exportSec.trend')} speak={p.valueTrend.map((v) => `${v.year}: ${v.usdMn}`).join('. ')} testID="export-trend">
            {p.valueTrend.map((v) => (
              <AppText key={v.year}>{t('exportSec.trendRow', { year: v.year, value: v.usdMn.toLocaleString('en-IN') })}</AppText>
            ))}
          </Card>
        ) : null}
        {p.deals?.length ? (
          <Card title={t('exportSec.deals')} speak={p.deals.map((d) => localName(d, chain)).join('. ')} testID="export-deals">
            {p.deals.map((d, i) => (
              <AppText key={i}>{localName(d, chain)}</AppText>
            ))}
          </Card>
        ) : null}
        {p.states.length ? <AppText tone="muted">{t('exportSec.states', { list: p.states.join(', ') })}</AppText> : null}
        <AppText tone="muted">{t('exportSec.note')}</AppText>
        <BigButton testID="export-product-help" label={t('exportSec.talk')} icon="account-voice" onPress={() => router.push({ pathname: '/request', params: { type: 'export_help' } })} />
      </ScrollView>
    </SafeAreaView>
  );
}
