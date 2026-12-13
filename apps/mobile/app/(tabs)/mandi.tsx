import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, type ContentBundle } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, EmptyState, Skeleton } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { useHome } from '@/features/today/api';
import { farmerDistrict, loadPrices, MandiError, type MandiRes } from '@/features/mandi/api';
import { SoonRow } from '@/features/me/components/SoonRow';
import { takePicked } from '@/features/places/pick';

const rs = (n: number) => formatINR(n).replace('₹', '');

/**
 * F31 Mandi prices: today's modal/min/max for one of the farmer's crops at the district's 3
 * nearest mandis, with the date. Change crop with the chips; a mandi opens its trend (F32).
 * Cost: the home doc (shared listener) and the cached profile; prices come from the Worker (D1).
 */
export default function MandiScreen() {
  const params = useLocalSearchParams<{ crop?: string }>();
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null | undefined>(undefined);
  const [bundle, setBundle] = useState<ContentBundle | null>(null);
  const [crop, setCrop] = useState<string | null>(params.crop ?? null);
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ok'; data: MandiRes } | { kind: 'error'; error: 'unknown' | 'failed' }>({ kind: 'loading' });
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

  // U6: a district picked in the place search (this screen only; the profile keeps its own).
  const [pickedName, setPickedName] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const p = takePicked('mandi');
      if (!p) return;
      setDistrict(p.districtId);
      setPickedName(p.districtName);
    }, []),
  );
  const chooseDistrict = () => router.push({ pathname: '/places/search', params: { purpose: 'mandi', mode: 'district', ...(district ? { near: district } : {}) } });

  // The farmer's running crops first, then the rest of the bundle's crops.
  const crops = useMemo(() => {
    const mine = [...new Set((home?.crops ?? []).map((c) => c.cropId))];
    const rest = (bundle?.crops ?? []).map((c) => c.id).filter((id) => !mine.includes(id));
    return [...mine, ...rest];
  }, [home, bundle]);
  const chosen = crop ?? crops[0] ?? null;

  const load = useCallback(() => {
    if (!district || !chosen) return;
    setState({ kind: 'loading' });
    loadPrices(district, chosen).then(
      (data) => setState({ kind: 'ok', data }),
      (e: unknown) => setState({ kind: 'error', error: e instanceof MandiError ? e.kind : 'failed' }),
    );
  }, [district, chosen]);
  useEffect(load, [load]);

  const nameOf = (id: string) => {
    const c = bundle?.crops.find((x) => x.id === id);
    return c ? localName(c.name, chain) : id;
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-background">
      <ScrollView testID="mandi" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('mandi.title')}</AppText>
        <View className="flex-row flex-wrap items-center gap-2">
          {pickedName ? (
            <AppText weight="medium" testID="mandi-district-name">
              {pickedName}
            </AppText>
          ) : null}
          <BigButton testID="mandi-change-district" label={t('places.chooseDistrict')} icon="map-search-outline" variant="secondary" onPress={chooseDistrict} />
        </View>
        {district === null ? (
          <EmptyState testID="mandi-no-district" icon="map-marker-question" title={t('mandi.title')} body={t('mandi.noDistrict')} />
        ) : !bundle || district === undefined ? (
          <Skeleton />
        ) : (
          <>
            <AppText variant="title">{t('mandi.cropLabel')}</AppText>
            <ScrollView horizontal contentContainerClassName="gap-2" showsHorizontalScrollIndicator={false}>
              {crops.slice(0, 12).map((id) => (
                <View key={id} style={{ minWidth: 140 }}>
                  <ChoiceRow testID={`mandi-crop-${id}`} label={nameOf(id)} selected={id === chosen} onPress={() => setCrop(id)} />
                </View>
              ))}
            </ScrollView>

            <AppText variant="title">{t('mandi.nearest')}</AppText>
            {state.kind === 'loading' ? (
              <Skeleton />
            ) : state.kind === 'error' ? (
              state.error === 'unknown' ? (
                <EmptyState testID="mandi-no-crop" icon="basket-off-outline" title={nameOf(chosen ?? '')} body={t('mandi.noCrop')} />
              ) : (
                <View className="gap-3">
                  <AppText tone="danger" testID="mandi-failed">
                    {t('mandi.failed')}
                  </AppText>
                  <BigButton testID="mandi-retry" label={t('mandi.retry')} icon="refresh" variant="secondary" onPress={load} />
                </View>
              )
            ) : state.data.markets.length ? (
              state.data.markets.map((m) => {
                const price = t('mandi.priceLine', { modal: rs(m.modal) });
                const range = m.min !== null && m.max !== null ? t('mandi.range', { min: rs(m.min), max: rs(m.max) }) : '';
                const on = t('mandi.on', { date: m.date });
                return (
                  <Card key={m.market} testID={`mandi-market-${m.market}`} title={m.market} speak={[m.market, nameOf(chosen ?? ''), price, range, on].filter(Boolean).join('. ')}>
                    <AppText variant="title" weight="bold">
                      {price}
                    </AppText>
                    {range ? <AppText>{range}</AppText> : null}
                    <AppText tone="muted">{on}</AppText>
                    <BigButton
                      testID={`mandi-market-${m.market}-trend`}
                      label={t('mandi.trend')}
                      icon="chart-line"
                      variant="secondary"
                      onPress={() => router.push({ pathname: '/mandi/trend', params: { market: m.market, crop: chosen ?? '' } })}
                    />
                  </Card>
                );
              })
            ) : (
              <EmptyState testID="mandi-none" icon="store-off-outline" title={nameOf(chosen ?? '')} body={t('mandi.none')} />
            )}
          </>
        )}
        <SoonRow place="mandi" title={t('mandi.soonTitle')} />
      </ScrollView>
    </SafeAreaView>
  );
}
