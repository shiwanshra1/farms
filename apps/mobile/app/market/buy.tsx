import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR, type CatalogueItem } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, EmptyState, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadCatalogue, loadMyPlace, MarketCallError, placeOrder, type MyPlace } from '@/features/market/api';
import { groupCatalogue, itemName, ringKm } from '@/features/market/market';
import { useCropNames } from '@/features/market/useCropNames';
import { buyerPlace } from '@/features/buyer/api';

/**
 * A31 Buy near me (§9.1): produce and byproducts on offer around my field, from the Worker's D1
 * catalogue (0 Firestore reads; the buyer's own farmer doc + 1 plot are 2 cached reads). Buyers see
 * the village and distance only. Order = 1 Worker call that rings nearby sellers.
 */
export default function BuyScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const { cropName } = useCropNames();
  const [place, setPlace] = useState<MyPlace | null | undefined>(undefined);
  const [items, setItems] = useState<CatalogueItem[] | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [sending, setSending] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      // A39: a buyer login has no farm; its place comes from the buyer profile.
      const p = fid ? await loadMyPlace(fid).catch(() => null) : await buyerPlace(user.uid).catch(() => null);
      setPlace(p);
      if (p?.cell) setItems(await loadCatalogue(p.cell).catch(() => []));
    })();
  }, [user?.uid]);

  const order = async (it: CatalogueItem) => {
    if (!place?.phone) return setError({ id: it.id, text: t('market.buy.noPhone') });
    const n = Number((qty[it.id] ?? '').trim());
    if (!(n > 0)) return setError({ id: it.id, text: t('market.err.qty') });
    if (n > it.quantity) return setError({ id: it.id, text: t('market.buy.tooMuch') });
    setError(null);
    setSending(it.id);
    try {
      const res = await placeOrder({
        items: [{ listingId: it.id, qty: n }],
        buyerCell: place.cell!,
        ...(place.villageId ? { buyerVillageId: place.villageId } : {}),
        buyerName: place.name || '—',
        buyerPhone: place.phone,
      });
      router.replace({ pathname: '/market/order/[id]', params: { id: res.id } });
    } catch (e) {
      setError({ id: it.id, text: e instanceof MarketCallError && e.code === 'too_much' ? t('market.buy.tooMuch') : t('market.err.generic') });
    } finally {
      setSending(null);
    }
  };

  if (place === undefined || (place?.cell && items === null)) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="market-buy-screen" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('market.buy.title')}
        </AppText>
        {!place?.cell ? (
          <EmptyState testID="market-buy-noplace" icon="map-marker-question" title={t('market.buy.title')} body={t('market.buy.noPlace')} />
        ) : !items?.length ? (
          <EmptyState testID="market-buy-none" icon="basket-off-outline" title={t('market.buy.title')} body={t('market.buy.none')} />
        ) : (
          groupCatalogue(items).map((g) => (
            <Card key={g.category} title={t(`market.buy.${g.category}`)} speak={t(`market.buy.${g.category}`)} testID={`market-buy-${g.category}`}>
              {g.items.map((it) => {
                const name = itemName(it.itemKey, t, cropName);
                const unit = t(`market.units.${it.unit}`);
                const price = t('market.buy.price', { price: formatINR(it.priceRsPerUnit), unit });
                const away = t('market.buy.away', { village: it.village, km: ringKm(it.ring) });
                return (
                  <Card key={it.id} title={name} speak={`${name}. ${price}. ${away}`} testID={`market-item-${it.id}`}>
                    <AppText weight="bold">{price}</AppText>
                    <AppText>{t('market.buy.has', { qty: it.quantity, unit })}</AppText>
                    <AppText tone="muted">{away}</AppText>
                    {it.organic ? <Badge label={t('market.buy.organic')} tone="success" icon="leaf" /> : null}
                    <TextField testID={`market-item-${it.id}-qty`} label={t('market.buy.qty', { unit })} value={qty[it.id] ?? ''} keyboardType="numeric" maxLength={8} onChangeText={(v) => setQty((q) => ({ ...q, [it.id]: v }))} />
                    {error?.id === it.id ? (
                      <AppText tone="danger" testID={`market-item-${it.id}-error`}>
                        {error.text}
                      </AppText>
                    ) : null}
                    <BigButton testID={`market-item-${it.id}-order`} label={t('market.buy.order')} icon="cart-outline" loading={sending === it.id} disabled={!!sending} onPress={() => void order(it)} />
                  </Card>
                );
              })}
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
