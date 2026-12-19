import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadPlots, type SavedPlot } from '@/features/plots/api';
import { loadMeForLand, saveLand, type MeForLand } from '@/features/land/api';
import { buildLand, emptyLand, PRICE_UNITS, type LandForm } from '@/features/land/land';

/**
 * A33 Sell or lease out (§11.1): pick one of my fields (area, soil, water and boundary come from it),
 * the price, the land record number and owner name as on record, and the owner declaration. Saved
 * as pending (1 write); the team checks the record and calls. Mark a new field first on Farm.
 */
export default function NewLandScreen() {
  const { t } = useT();
  const { kind: raw } = useLocalSearchParams<{ kind?: string }>();
  const kind = raw === 'lease_out' ? 'lease_out' : 'sell';
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [me, setMe] = useState<MeForLand | null>(null);
  const [plots, setPlots] = useState<SavedPlot[]>([]);
  const [form, setForm] = useState<LandForm>(() => emptyLand(kind));
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const fid = await currentFarmerId(user);
      if (!fid) return;
      const [m, p] = await Promise.all([loadMeForLand(fid).catch(() => null), loadPlots(fid).catch(() => [])]);
      setMe(m);
      setPlots(p);
    })();
  }, [user?.uid]);

  const set = (patch: Partial<LandForm>) => setForm((f) => ({ ...f, ...patch }));
  const save = async () => {
    if (!me) return;
    const r = buildLand(form, plots.find((p) => p.id === form.plotId), me);
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setState('saving');
    try {
      await saveLand(r.doc);
      setState('saved');
    } catch {
      setState('idle');
      setError(t('landMkt.err.save'));
    }
  };

  if (state === 'saved') {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        <AppText variant="headline" testID="land-saved">
          {t('landMkt.saved')}
        </AppText>
        <BigButton testID="land-saved-back" label={t('landMkt.title')} icon="arrow-left" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="land-new" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {kind === 'sell' ? t('landMkt.sell') : t('landMkt.leaseOut')}
        </AppText>
        <AppText tone="muted">{t('landMkt.privacy')}</AppText>
        <Card title={t('landMkt.which')} speak={t('landMkt.which')}>
          {plots.length ? null : <AppText tone="muted">{t('landMkt.noPlots')}</AppText>}
          {plots.map((p) => (
            <ChoiceRow key={p.id} testID={`land-plot-${p.id}`} label={`${p.name} · ${t('landMkt.acres', { count: Math.round(p.areaAcres * 100) / 100 })}`} selected={form.plotId === p.id} onPress={() => set({ plotId: p.id })} />
          ))}
        </Card>
        <TextField testID="land-price" label={t('landMkt.price')} value={form.price} keyboardType="numeric" maxLength={11} onChangeText={(price) => set({ price })} />
        <Card title={t('landMkt.priceIs')} speak={t('landMkt.priceIs')}>
          {PRICE_UNITS[kind].map((u) => (
            <ChoiceRow key={u} testID={`land-unit-${u}`} label={t(`landMkt.unitName.${u}`)} selected={form.priceUnit === u} onPress={() => set({ priceUnit: u })} />
          ))}
        </Card>
        {kind === 'lease_out' ? <TextField testID="land-years" label={t('landMkt.years')} value={form.leaseYears} keyboardType="numeric" maxLength={2} onChangeText={(leaseYears) => set({ leaseYears })} /> : null}
        <Card title={t('landMkt.road')} speak={t('landMkt.road')}>
          <ChoiceRow testID="land-road-yes" label={t('landMkt.yes')} selected={form.road === true} onPress={() => set({ road: true })} />
          <ChoiceRow testID="land-road-no" label={t('landMkt.no')} selected={form.road === false} onPress={() => set({ road: false })} />
        </Card>
        <TextField testID="land-record" label={t('landMkt.record')} value={form.recordNo} maxLength={60} onChangeText={(recordNo) => set({ recordNo })} />
        <TextField testID="land-owner" label={t('landMkt.ownerName')} value={form.ownerName} maxLength={80} onChangeText={(ownerName) => set({ ownerName })} />
        <Card title={t('landMkt.declare')} speak={t('landMkt.declare')}>
          <ChoiceRow testID="land-declare-owner" label={t('landMkt.iOwn')} selected={form.declaration === 'owner'} onPress={() => set({ declaration: 'owner' })} />
          <ChoiceRow testID="land-declare-authorised" label={t('landMkt.iAuth')} selected={form.declaration === 'authorised'} onPress={() => set({ declaration: 'authorised' })} />
        </Card>
        {error ? (
          <AppText tone="danger" testID="land-error">
            {error}
          </AppText>
        ) : null}
        <BigButton testID="land-save" label={t('landMkt.save')} icon="send" loading={state === 'saving'} disabled={!me || state === 'saving'} onPress={() => void save()} />
      </ScrollView>
    </SafeAreaView>
  );
}
