import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { exportSuit, landSuits, type ContentBundle, type EngineSnapshot } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { loadFieldInputs } from '@/features/exports/api';

/**
 * A32 Export (§9.4): export products from founder content, with "Your land suits this" when M-SUIT
 * for the farmer's fields reaches the content threshold. No live trade data. Cost: content from the
 * cached bundle; fields + their newest plan (see loadFieldInputs).
 */
export default function ExportScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [bundle, setBundle] = useState<ContentBundle | null | undefined>(undefined);
  const [fields, setFields] = useState<EngineSnapshot[]>([]);

  useEffect(() => {
    loadContent().then(
      (c) => setBundle(c.bundle),
      () => setBundle(null),
    );
  }, []);
  useEffect(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      if (fid) setFields(await loadFieldInputs(fid).catch(() => []));
    })();
  }, [user?.uid]);

  if (bundle === undefined) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  const ex = bundle?.exports;
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="export" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('exportSec.title')}
        </AppText>
        <AppText tone="muted">{t('exportSec.intro')}</AppText>
        {!ex?.products.length ? <EmptyState testID="export-none" icon="earth-off" title={t('exportSec.title')} body={t('exportSec.none')} /> : null}
        {ex?.products.map((p) => {
          const name = localName(p.name, chain);
          const suits = p.cropId && bundle ? landSuits(exportSuit(p.cropId, fields, bundle), ex.suitThreshold) : false;
          return (
            <Card key={p.id} title={name} speak={`${name}. ${suits ? t('exportSec.suits') : ''}`} testID={`export-${p.id}`}>
              {suits ? <Badge testID={`export-${p.id}-suits`} label={t('exportSec.suits')} tone="success" icon="check-decagram-outline" /> : null}
              <AppText tone="muted">{t('exportSec.hs', { code: p.hsCode })}</AppText>
              {p.importers.length ? <AppText>{t('exportSec.buyers', { list: p.importers.slice(0, 4).join(', ') })}</AppText> : null}
              <BigButton testID={`export-${p.id}-open`} label={t('exportSec.open')} icon="clipboard-check-outline" variant="secondary" onPress={() => router.push({ pathname: '/export/[id]', params: { id: p.id } })} />
            </Card>
          );
        })}
        <BigButton testID="export-help" label={t('exportSec.talk')} icon="account-voice" onPress={() => router.push({ pathname: '/request', params: { type: 'export_help' } })} />
      </ScrollView>
    </SafeAreaView>
  );
}
