import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATALOGUE_KM, formatINR, type CatalogueItem, type CatalogueKm } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Chip, EmptyState, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadCatalogue, loadMyPlace, MarketCallError, placeOrder, type MyPlace } from '@/features/market/api';
import { filterCatalogue, groupCatalogue, itemChoices, itemName, ringKm } from '@/features/market/market';
import { useCropNames } from '@/features/market/useCropNames';
import { buyerPlace } from '@/features/buyer/api';

/**
 * A31 Buy near me (§9.1): produce and byproducts on offer around my field, from the Worker's D1
 * catalogue (0 Firestore reads; the buyer's own farmer doc + 1 plot are 2 cached reads). Buyers see
 * the village and distance only. Order = 1 Worker call that rings nearby sellers. 0.3.2: pick
 * 10, 25 or 50 km (one Worker call each time), and narrow the list by item or a typed word (on the
 * phone, no call).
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
  const [km, setKm] = useState<CatalogueKm>(10);
  const [text, setText] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const nameOf = (key: string) => itemName(key, t, cropName);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      // A39: a buyer login has no farm; its place comes from the buyer profile.
      const p = fid ? await loadMyPlace(fid).catch(() => null) : await buyerPlace(user.uid).catch(() => null);
      setPlace(p);
    })();
  }, [user?.uid]);

  useEffect(() => {
    const cell = place?.cell;
    if (!cell) return;
    setItems(null);
    void loadCatalogue(cell, km)
      .catch(() => [])
      .then(setItems);
  }, [place?.cell, km]);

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

  const renderGroups = (shown: CatalogueItem[]) =>
    !shown.length ? (
      <EmptyState testID="market-buy-nomatch" icon="magnify-close" title={t('market.buy.title')} body={t('market.buy.noMatch')} />
    ) : (
      groupCatalogue(shown).map((g) => (
        <Card key={g.category} title={t(`market.buy.${g.category}`)} speak={t(`market.buy.${g.category}`)} testID={`market-buy-${g.category}`}>
          {g.items.map((it) => {
            const name = nameOf(it.itemKey);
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
    );

  if (place === undefined) {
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
        ) : (
          <>
            <AppText weight="medium">{t('market.buy.within')}</AppText>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
              {CATALOGUE_KM.map((k) => (
                <Chip key={k} testID={`market-buy-km-${k}`} label={t('market.buy.km', { km: k })} selected={km === k} onPress={() => setKm(k)} />
              ))}
            </View>
            {items === null ? (
              <Skeleton lines={4} />
            ) : !items.length ? (
              <EmptyState testID="market-buy-none" icon="basket-off-outline" title={t('market.buy.title')} body={km < 50 ? t('market.buy.noneWider') : t('market.buy.none')} />
            ) : (
              <>
                <TextField testID="market-buy-search" label={t('market.buy.search')} placeholder={t('market.buy.searchHint')} value={text} onChangeText={setText} maxLength={40} />
                <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
                  <Chip testID="market-buy-pick-all" label={t('market.buy.all')} selected={pick === null} onPress={() => setPick(null)} />
                  {itemChoices(items, nameOf).map((c) => (
                    <Chip key={c.itemKey} testID={`market-buy-pick-${c.itemKey}`} label={c.name} selected={pick === c.itemKey} onPress={() => setPick(pick === c.itemKey ? null : c.itemKey)} />
                  ))}
                </View>
                {renderGroups(filterCatalogue(items, { itemKey: pick, text }, nameOf))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
