import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { groupIndian, type ContentBundle, type MandiLatestRes, type MandiMarketsRes, type MandiPrice } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { hasDistrictData } from '@/features/pilot/pilot';
import { AppText, Badge, BigButton, Card, ChoiceRow, EmptyState, ExploreLink, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { useHome } from '@/features/today/api';
import { farmerDistrict, loadLatest, loadMarkets } from '@/features/mandi/api';
import { change, dayMonth, shareText } from '@/features/mandi/price';
import { SoonRow } from '@/features/me/components/SoonRow';
import { takePicked } from '@/features/places/pick';

type Load<T> = { kind: 'loading' } | { kind: 'ok'; data: T } | { kind: 'error' };

/**
 * M01 Mandi (UX 1.1 §5.4): the district's mandis as chips (reported in the last 30 days), every
 * commodity at the chosen mandi with its 14-day change, my crops first, a search box. Explore opens
 * the crop price screen; Share sends one price. 0 Firestore reads beyond the shared home listener
 * and the cached profile: prices come from the Worker (D1).
 */
export default function MandiScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null | undefined>(undefined);
  const [bundle, setBundle] = useState<ContentBundle | null>(null);
  const [markets, setMarkets] = useState<Load<MandiMarketsRes['markets']>>({ kind: 'loading' });
  const [market, setMarket] = useState<string | null>(null);
  const [prices, setPrices] = useState<Load<MandiLatestRes>>({ kind: 'loading' });
  const [query, setQuery] = useState('');
  const { home } = useHome(farmerId);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      setDistrict(id ? await farmerDistrict(id).catch(() => null) : null);
    })();
    void loadContent().then((c) => setBundle(c.bundle), () => undefined);
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  // A district picked in the place search (this screen only; the profile keeps its own).
  const [pickedName, setPickedName] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const p = takePicked('mandi');
      if (!p) return;
      setDistrict(p.districtId);
      setPickedName(p.districtName);
      setMarket(null);
    }, []),
  );
  const chooseDistrict = () => router.push({ pathname: '/places/search', params: { purpose: 'mandi', mode: 'district', ...(district ? { near: district } : {}) } });

  const loadAll = useCallback(() => {
    if (!district) return;
    setMarkets({ kind: 'loading' });
    loadMarkets(district).then(
      (r) => {
        setMarkets({ kind: 'ok', data: r.markets });
        setMarket((m) => (m && r.markets.some((x) => x.market === m) ? m : (r.markets[0]?.market ?? null)));
      },
      () => setMarkets({ kind: 'error' }),
    );
  }, [district]);
  useEffect(loadAll, [loadAll]);

  const loadPrices = useCallback(() => {
    if (!district || !market) return;
    setPrices({ kind: 'loading' });
    loadLatest(district, market).then(
      (data) => setPrices({ kind: 'ok', data }),
      () => setPrices({ kind: 'error' }),
    );
  }, [district, market]);
  useEffect(loadPrices, [loadPrices]);

  const mine = useMemo(() => new Set((home?.crops ?? []).map((c) => c.cropId)), [home]);
  const nameOf = useCallback(
    (p: Pick<MandiPrice, 'commodity' | 'commodityId'>) => {
      const c = p.commodityId ? bundle?.crops.find((x) => x.id === p.commodityId) : undefined;
      return c ? localName(c.name, chain) : p.commodity;
    },
    [bundle, chain],
  );
  const rows = useMemo(() => {
    if (prices.kind !== 'ok') return [];
    const q = query.trim().toLowerCase();
    return prices.data.prices
      .filter((p) => !q || nameOf(p).toLowerCase().includes(q) || p.commodity.toLowerCase().includes(q))
      .map((p) => ({ p, mine: !!p.commodityId && mine.has(p.commodityId) }))
      .sort((a, b) => Number(b.mine) - Number(a.mine));
  }, [prices, query, mine, nameOf]);

  const explore = (p: MandiPrice) =>
    router.push({ pathname: '/mandi/[commodity]', params: { commodity: p.commodityId ?? p.commodity, name: nameOf(p), district: district ?? '', market: p.market } });
  const share = (p: MandiPrice) => void Share.share({ message: shareText(t, nameOf(p), p) });

  const failed = (testID: string, retry: () => void) => (
    <View className="gap-3">
      <AppText tone="danger" testID={testID}>
        {t('mandi.failed')}
      </AppText>
      <BigButton testID={`${testID}-retry`} label={t('mandi.retry')} icon="refresh" variant="secondary" onPress={retry} />
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="mandi" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline">{t('mandi.title')}</AppText>
        <BigButton testID="mandi-market" label={t('market.open')} icon="storefront-outline" onPress={() => router.push('/market')} />
        <BigButton testID="mandi-buy" label={t('market.buy.title')} icon="basket-outline" variant="secondary" onPress={() => router.push('/market/buy')} />
        <BigButton testID="mandi-export" label={t('exportSec.tab')} icon="earth" variant="secondary" onPress={() => router.push('/export')} />
        <View className="flex-row flex-wrap items-center gap-2">
          {pickedName ? (
            <AppText weight="medium" testID="mandi-district-name">
              {t('mandi.district')}: {pickedName}
            </AppText>
          ) : null}
          <BigButton testID="mandi-change-district" label={t('places.chooseDistrict')} icon="map-search-outline" variant="secondary" onPress={chooseDistrict} />
        </View>
        {district === null ? (
          <EmptyState testID="mandi-no-district" icon="map-marker-question" title={t('mandi.title')} body={t('mandi.noDistrict')} />
        ) : district === undefined || markets.kind === 'loading' ? (
          <Skeleton />
        ) : markets.kind === 'error' ? (
          failed('mandi-failed', loadAll)
        ) : !markets.data.length ? (
          hasDistrictData(district) ? (
            <EmptyState testID="mandi-no-mandis" icon="store-off-outline" title={t('mandi.title')} body={t('mandi.noMandis')} />
          ) : (
            <EmptyState testID="mandi-area-soon" icon="map-clock-outline" title={t('pilot.soonTitle')} body={t('pilot.soonMandi')} />
          )
        ) : (
          <>
            <AppText variant="title">{t('mandi.mandiLabel')}</AppText>
            <ScrollView horizontal contentContainerClassName="gap-2" showsHorizontalScrollIndicator={false}>
              {markets.data.map((m) => (
                <View key={m.market} style={{ minWidth: 140 }}>
                  <ChoiceRow testID={`mandi-chip-${m.market}`} label={m.market} selected={m.market === market} onPress={() => setMarket(m.market)} />
                </View>
              ))}
            </ScrollView>
            <TextField testID="mandi-search" label={t('mandi.search')} placeholder={t('mandi.searchHint')} value={query} onChangeText={setQuery} />
            {market ? <AppText variant="title">{t('mandi.listTitle', { market })}</AppText> : null}
            {prices.kind === 'loading' ? (
              <Skeleton />
            ) : prices.kind === 'error' ? (
              failed('mandi-prices-failed', loadPrices)
            ) : rows.length ? (
              rows.map(({ p, mine: isMine }) => {
                const name = nameOf(p);
                const price = t('mandi.priceLine', { modal: groupIndian(p.modal) });
                const range = t('mandi.range', { min: groupIndian(p.min), max: groupIndian(p.max) });
                const on = t('mandi.on', { date: dayMonth(t, p.date) });
                const ch = change(t, p.change14dPct);
                return (
                  <Card key={p.commodity} testID={`mandi-row-${p.commodity}`} title={name} speak={[name, price, range, on, ch?.text].filter(Boolean).join('. ')}>
                    {isMine ? <Badge testID={`mandi-row-${p.commodity}-mine`} label={t('mandi.myCrop')} tone="success" icon="sprout" /> : null}
                    <AppText variant="title" weight="bold">
                      {price}
                    </AppText>
                    <AppText>{range}</AppText>
                    <AppText tone="muted">{on}</AppText>
                    {ch ? <Badge testID={`mandi-row-${p.commodity}-change`} label={ch.text} icon={ch.icon} tone={ch.tone === 'muted' ? 'neutral' : ch.tone} /> : null}
                    <View className="flex-row flex-wrap items-center justify-between gap-2">
                      <ExploreLink testID={`mandi-row-${p.commodity}-explore`} label={t('mandi.explore')} onPress={() => explore(p)} />
                      <BigButton testID={`mandi-row-${p.commodity}-share`} label={t('mandi.share')} icon="share-variant" variant="secondary" onPress={() => share(p)} />
                    </View>
                  </Card>
                );
              })
            ) : (
              <EmptyState testID="mandi-none" icon="basket-off-outline" title={market ?? t('mandi.title')} body={query ? t('mandi.noMatch') : t('mandi.none')} />
            )}
          </>
        )}
        <SoonRow place="mandi" title={t('mandi.soonSellers')} look="chip" />
      </ScrollView>
    </SafeAreaView>
  );
}
