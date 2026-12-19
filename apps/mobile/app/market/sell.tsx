import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { activeCropsByPlot } from '@/features/plots/api';
import { createListing, MarketCallError } from '@/features/market/api';
import { BYPRODUCT_UNIT, BYPRODUCT_UNITS, BYPRODUCTS, draftToReq, PRODUCE_UNITS, type Draft } from '@/features/market/market';
import { useCropNames } from '@/features/market/useCropNames';

type Running = { planId: string; plotId: string; cropId: string };

/**
 * A31 Sell (§9.1, §9.3). From a running crop: tap the crop, type how much and the price, List it
 * (≤ 5 taps). The Worker copies the village and H3 cell from the field. Cost: 1 crop plans query.
 */
export default function SellScreen() {
  const { t } = useT();
  const { category: raw } = useLocalSearchParams<{ category?: string }>();
  const category = raw === 'byproduct' ? 'byproduct' : 'produce';
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const { crops, cropName } = useCropNames();
  const [running, setRunning] = useState<Running[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [draft, setDraft] = useState<Draft>({ category, itemKey: '', quantity: '', unit: category === 'produce' ? 'qtl' : 'qtl', price: '', organic: false, delivery: 'pickup' });
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');

  useEffect(() => {
    if (!user || category !== 'produce') return;
    void (async () => {
      const fid = await currentFarmerId(user);
      if (!fid) return;
      const byPlot = await activeCropsByPlot(fid).catch(() => ({}));
      setRunning(Object.entries(byPlot).flatMap(([plotId, list]) => list.map((c) => ({ planId: c.planId, plotId, cropId: c.cropId }))));
    })();
  }, [user?.uid, category]);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const units = category === 'produce' ? PRODUCE_UNITS : BYPRODUCT_UNITS;
  const unitName = t(`market.units.${draft.unit}`);

  const submit = async () => {
    const r = draftToReq(draft, new Date());
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setState('sending');
    try {
      await createListing(r.req);
      setState('done');
    } catch (e) {
      setState('idle');
      setError(e instanceof MarketCallError && e.code === 'no_place' ? t('market.sell.noPlace') : t('market.err.generic'));
    }
  };

  if (state === 'done') {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText variant="headline" testID="market-sell-done">
          {t('market.sell.done')}
        </AppText>
        <BigButton testID="market-sell-back" label={t('market.title')} icon="arrow-left" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="market-sell" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {category === 'produce' ? t('market.sell.title') : t('market.sell.titleByproduct')}
        </AppText>
        <AppText tone="muted">{t('market.sell.privacy')}</AppText>

        <Card title={category === 'produce' ? t('market.sell.fromCrop') : t('market.sell.item')} speak={t('market.sell.item')}>
          {category === 'produce'
            ? running.map((c) => (
                <ChoiceRow
                  key={c.planId}
                  testID={`market-sell-crop-${c.cropId}`}
                  label={cropName(c.cropId) ?? c.cropId}
                  selected={draft.itemKey === c.cropId && draft.plotId === c.plotId}
                  onPress={() => set({ itemKey: c.cropId, cropId: c.cropId, plotId: c.plotId })}
                />
              ))
            : BYPRODUCTS.map((b) => (
                <ChoiceRow key={b} testID={`market-sell-item-${b}`} label={t(`market.items.${b}`)} selected={draft.itemKey === b} onPress={() => set({ itemKey: b, unit: BYPRODUCT_UNIT[b] })} />
              ))}
          {category === 'produce' && !showAll ? (
            <BigButton testID="market-sell-other" label={t('market.sell.other')} icon="sprout-outline" variant="secondary" onPress={() => setShowAll(true)} />
          ) : null}
          {category === 'produce' && showAll
            ? crops.map((c) => (
                <ChoiceRow
                  key={c.id}
                  testID={`market-sell-any-${c.id}`}
                  label={cropName(c.id) ?? c.id}
                  selected={draft.itemKey === c.id && !draft.plotId}
                  onPress={() => set({ itemKey: c.id, cropId: c.id, plotId: undefined })}
                />
              ))
            : null}
        </Card>

        <TextField testID="market-sell-qty" label={t('market.sell.qty')} value={draft.quantity} keyboardType="numeric" maxLength={9} onChangeText={(quantity) => set({ quantity })} />
        <Card title={t('market.sell.unit')} speak={t('market.sell.unit')}>
          {units.map((u) => (
            <ChoiceRow key={u} testID={`market-sell-unit-${u}`} label={t(`market.units.${u}`)} selected={draft.unit === u} onPress={() => set({ unit: u })} />
          ))}
        </Card>
        <TextField testID="market-sell-price" label={t('market.sell.price', { unit: unitName })} value={draft.price} keyboardType="numeric" maxLength={8} onChangeText={(price) => set({ price })} />
        <Card title={t('market.sell.delivery')} speak={t('market.sell.delivery')}>
          {(['pickup', 'delivery', 'both'] as const).map((d) => (
            <ChoiceRow key={d} testID={`market-sell-delivery-${d}`} label={t(`market.sell.${d === 'delivery' ? 'deliver' : d}`)} selected={draft.delivery === d} onPress={() => set({ delivery: d })} />
          ))}
          <ChoiceRow kind="checkbox" testID="market-sell-organic" label={t('market.sell.organic')} selected={draft.organic} onPress={() => set({ organic: !draft.organic })} />
        </Card>

        {error ? (
          <AppText tone="danger" testID="market-sell-error">
            {error}
          </AppText>
        ) : null}
        <BigButton testID="market-sell-submit" label={t('market.sell.submit')} icon="storefront-outline" loading={state === 'sending'} disabled={state === 'sending'} onPress={() => void submit()} />
      </ScrollView>
    </SafeAreaView>
  );
}
