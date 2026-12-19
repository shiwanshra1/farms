import { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadMyListings, loadMyOrders, setListingStatus, type LiveOrder, type MyListing } from '@/features/market/api';
import { itemName } from '@/features/market/market';
import { useCropNames } from '@/features/market/useCropNames';

/**
 * A31 marketplace hub (§9.1–9.3): sell produce or byproducts, buy near me, buyers near me, my
 * listings and orders. Cost on open: ≤ 30 listing reads + 3 order queries (≤ 20 each); no listener.
 */
export default function MarketScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const { cropName } = useCropNames();
  const [listings, setListings] = useState<MyListing[]>([]);
  const [orders, setOrders] = useState<{ bought: LiveOrder[]; sold: LiveOrder[]; offered: LiveOrder[] }>({ bought: [], sold: [], offered: [] });

  const reload = useCallback(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      const [l, o] = await Promise.all([fid ? loadMyListings(fid).catch(() => []) : Promise.resolve([]), loadMyOrders(user.uid, fid).catch(() => null)]);
      setListings(l);
      if (o) setOrders(o);
    })();
    // Reload on focus and on a new sign-in only.
  }, [user?.uid]);
  useFocusEffect(reload);

  const name = (key: string) => itemName(key, t, cropName);
  const toggle = async (l: MyListing, status: 'active' | 'paused' | 'sold') => {
    await setListingStatus(l.id, status).catch(() => null);
    reload();
  };
  const orderButton = (o: LiveOrder, prefix: string) => (
    <BigButton
      key={o.id}
      testID={`${prefix}-${o.id}`}
      label={`${o.items.map((i) => name(i.itemKey)).join(', ')} · ${t(`market.st.${o.status}`)}`}
      icon="receipt-text-outline"
      variant={prefix === 'market-offered' ? 'primary' : 'secondary'}
      onPress={() => router.push({ pathname: '/market/order/[id]', params: { id: o.id } })}
    />
  );
  const sold = orders.sold.filter((o) => !orders.offered.some((x) => x.id === o.id));

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="market" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {t('market.title')}
        </AppText>
        <AppText tone="muted">{t('market.intro')}</AppText>
        <BigButton testID="market-sell-produce" label={t('market.sellProduce')} icon="storefront-outline" onPress={() => router.push({ pathname: '/market/sell', params: { category: 'produce' } })} />
        <BigButton testID="market-sell-byproduct" label={t('market.sellByproduct')} icon="recycle" variant="secondary" onPress={() => router.push({ pathname: '/market/sell', params: { category: 'byproduct' } })} />
        <BigButton testID="market-buy" label={t('market.buy')} icon="basket-outline" variant="secondary" onPress={() => router.push('/market/buy')} />
        <BigButton testID="market-buyers" label={t('market.buyers')} icon="account-search-outline" variant="secondary" onPress={() => router.push('/market/buyers')} />

        {orders.offered.length ? (
          <Card title={t('market.offered')} speak={t('market.offered')} testID="market-offered">
            {orders.offered.map((o) => orderButton(o, 'market-offered'))}
          </Card>
        ) : null}

        <Card title={t('market.mine')} speak={t('market.mine')} testID="market-mine">
          {listings.length ? null : <AppText tone="muted">{t('market.noListings')}</AppText>}
          {listings.map((l) => (
            <Card key={l.id} title={name(l.itemKey)} speak={`${name(l.itemKey)}. ${t(`market.status.${l.status}`)}`} testID={`market-listing-${l.id}`}>
              <Badge label={t(`market.status.${l.status}`)} tone={l.status === 'active' ? 'success' : 'neutral'} icon={l.status === 'active' ? 'check-circle-outline' : 'pause-circle-outline'} />
              <AppText>{t('market.buy.has', { qty: l.quantity, unit: t(`market.units.${l.unit}`) })}</AppText>
              <AppText>{t('market.buy.price', { price: formatINR(l.priceRsPerUnit), unit: t(`market.units.${l.unit}`) })}</AppText>
              {l.status === 'active' ? (
                <>
                  <BigButton testID={`market-listing-${l.id}-pause`} label={t('market.pause')} icon="pause" variant="secondary" onPress={() => void toggle(l, 'paused')} />
                  <BigButton testID={`market-listing-${l.id}-sold`} label={t('market.markSold')} icon="check-all" variant="secondary" onPress={() => void toggle(l, 'sold')} />
                </>
              ) : l.status === 'paused' ? (
                <BigButton testID={`market-listing-${l.id}-resume`} label={t('market.resume')} icon="play" variant="secondary" onPress={() => void toggle(l, 'active')} />
              ) : null}
            </Card>
          ))}
        </Card>

        <Card title={t('market.sold')} speak={t('market.sold')} testID="market-sold">
          {sold.length ? sold.map((o) => orderButton(o, 'market-sold')) : <AppText tone="muted">{t('market.noOrders')}</AppText>}
        </Card>
        <Card title={t('market.bought')} speak={t('market.bought')} testID="market-bought">
          {orders.bought.length ? orders.bought.map((o) => orderButton(o, 'market-bought')) : <AppText tone="muted">{t('market.noOrders')}</AppText>}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
