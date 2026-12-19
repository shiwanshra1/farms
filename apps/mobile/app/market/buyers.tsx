import { useEffect, useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { farmerInfo } from '@/features/farm/api';
import { loadBuyers, type Buyer } from '@/features/market/api';
import { useCropNames } from '@/features/market/useCropNames';

/**
 * A31 Buyers near me (§9.2): traders, FPOs, processors and cold stores in my district, from the
 * staff-kept `buyers` directory (business data). ≤ 30 reads + my farmer doc (cached).
 */
export default function BuyersScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const { cropName } = useCropNames();
  const [buyers, setBuyers] = useState<Buyer[] | null>(null);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      const info = fid ? await farmerInfo(fid).catch(() => null) : null;
      setBuyers(info ? await loadBuyers(info.districtId).catch(() => []) : []);
    })();
  }, [user?.uid]);

  if (!buyers) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  const digits = (p: string) => p.replace(/\D/g, '');

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="market-buyers-screen" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('market.buyersPage.title')}
        </AppText>
        <AppText tone="muted">{t('market.buyersPage.intro')}</AppText>
        {buyers.length ? null : <EmptyState testID="market-buyers-none" icon="account-search-outline" title={t('market.buyersPage.title')} body={t('market.buyersPage.none')} />}
        {buyers.map((b) => {
          const kind = t(`market.buyersPage.kinds.${b.kind}`);
          const crops = b.cropIds.map((c) => cropName(c) ?? c).join(', ');
          return (
            <Card key={b.id} title={b.name} speak={`${b.name}. ${kind}. ${crops}`} testID={`market-buyer-${b.id}`}>
              <AppText>{kind}</AppText>
              {crops ? <AppText tone="muted">{crops}</AppText> : null}
              {b.verified ? <Badge label={t('market.buyersPage.verified')} tone="success" icon="check-decagram-outline" /> : null}
              <BigButton testID={`market-buyer-${b.id}-call`} label={t('market.buyersPage.call')} icon="phone" onPress={() => void Linking.openURL(`tel:${b.phone}`)} />
              {b.whatsapp ? (
                <BigButton testID={`market-buyer-${b.id}-wa`} label={t('market.buyersPage.whatsapp')} icon="whatsapp" variant="secondary" onPress={() => void Linking.openURL(`https://wa.me/${digits(b.phone)}`)} />
              ) : null}
            </Card>
          );
        })}
        <BigButton testID="market-buyers-connect" label={t('market.buyersPage.connect')} icon="account-voice" variant="secondary" onPress={() => router.push({ pathname: '/request', params: { type: 'contact' } })} />
      </ScrollView>
    </SafeAreaView>
  );
}
