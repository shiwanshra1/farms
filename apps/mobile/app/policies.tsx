import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR, POLICY_SCHEMES } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, ChoiceRow, EmptyState, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { ensurePermission } from '@/features/alerts/notifications';
import { loadSettings } from '@/features/settings/settings';
import { useCropNames } from '@/features/market/useCropNames';
import { istToday } from '@/features/plan/plan';
import { useHome } from '@/features/today/api';
import { addPolicy, loadPolicies, removePolicy, syncPolicyReminders } from '@/features/policies/api';
import { draftToPolicy, emptyPolicy, policyReminders, type PolicyDraft, type SavedPolicy } from '@/features/policies/policies';

const SEASONS = ['kharif', 'rabi', 'zaid'] as const;

/**
 * A35 Add my policy (§13): the farmer keeps their crop insurance policies here and the phone
 * reminds them 7 days and 1 day before a policy ends (local notifications, no server). No claim
 * documents (no uploads in this phase). Cost: 1 query (≤ 20) on open, 1 write per add or delete.
 */
export default function PoliciesScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [list, setList] = useState<SavedPolicy[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [allCrops, setAllCrops] = useState(false);
  const [draft, setDraft] = useState<PolicyDraft>(() => emptyPolicy(Number(istToday().slice(0, 4))));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { crops, cropName } = useCropNames();
  const { home } = useHome(farmerId);

  const remind = useCallback(
    async (policies: SavedPolicy[]) => {
      if (!(await ensurePermission().catch(() => false))) return;
      const hour = (await loadSettings()).reminderHour;
      await syncPolicyReminders(policyReminders(policies, new Date(), hour), (r) => ({
        title: t('policies.remindTitle'),
        body: t('policies.remindBody', { count: r.daysLeft, no: r.policyNo, date: r.expiry }),
      })).catch(() => undefined);
    },
    [t],
  );
  const reload = useCallback(
    async (id: string) => {
      const p = await loadPolicies(id).catch(() => []);
      setList(p);
      await remind(p);
    },
    [remind],
  );

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      if (id) await reload(id);
      else setList([]);
    })();
    // Only a new sign-in should reload.
  }, [user?.uid]);

  const set = (patch: Partial<PolicyDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const save = async () => {
    if (!farmerId) return;
    const r = draftToPolicy(draft);
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setBusy(true);
    try {
      await addPolicy(farmerId, r.data);
      setAdding(false);
      setDraft(emptyPolicy(Number(istToday().slice(0, 4))));
      await reload(farmerId);
    } catch {
      setError(t('policies.err.save'));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (!farmerId) return;
    setBusy(true);
    await removePolicy(farmerId, id).catch(() => undefined);
    setBusy(false);
    await reload(farmerId);
  };

  const mine = [...new Set((home?.crops ?? []).map((c) => c.cropId))];
  const cropChoices = allCrops || !mine.length ? crops.map((c) => c.id) : mine;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="policies" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('policies.title')}
        </AppText>
        <AppText tone="muted">{t('policies.intro')}</AppText>
        {list === null ? <Skeleton lines={3} /> : null}
        {list?.length === 0 && !adding ? <EmptyState testID="policies-none" icon="shield-outline" title={t('policies.title')} body={t('policies.none')} /> : null}
        {list?.map((p) => {
          const crop = cropName(p.cropId) ?? p.cropId;
          const title = `${t(`policies.scheme.${p.scheme}`)} · ${crop}`;
          return (
            <Card key={p.id} testID={`policy-${p.id}`} title={title} speak={`${title}. ${t('policies.number', { no: p.policyNo })}. ${p.expiry ? t('policies.ends', { date: p.expiry }) : ''}`}>
              <AppText>{t('policies.number', { no: p.policyNo })}</AppText>
              <AppText tone="muted">{`${p.insurer} · ${t(`policies.seasonName.${p.season}`)} ${p.year}`}</AppText>
              {p.sumInsuredRs !== undefined ? <AppText>{t('policies.sum', { amount: formatINR(p.sumInsuredRs) })}</AppText> : null}
              {p.premiumRs !== undefined ? <AppText>{t('policies.premiumPaid', { amount: formatINR(p.premiumRs) })}</AppText> : null}
              {p.expiry ? <Badge icon="bell-ring-outline" tone="todo" label={t('policies.ends', { date: p.expiry })} /> : null}
              <BigButton testID={`policy-${p.id}-delete`} label={t('policies.delete')} icon="delete-outline" variant="secondary" disabled={busy} onPress={() => void remove(p.id)} />
            </Card>
          );
        })}
        {adding ? (
          <Card testID="policy-form" title={t('policies.add')} speak={t('policies.add')}>
            <AppText weight="bold">{t('policies.which')}</AppText>
            {POLICY_SCHEMES.map((s) => (
              <ChoiceRow key={s} testID={`policy-scheme-${s}`} label={t(`policies.scheme.${s}`)} selected={draft.scheme === s} onPress={() => set({ scheme: s })} />
            ))}
            <TextField testID="policy-no" label={t('policies.no')} value={draft.policyNo} maxLength={40} onChangeText={(policyNo) => set({ policyNo })} />
            <TextField testID="policy-insurer" label={t('policies.insurer')} value={draft.insurer} maxLength={80} onChangeText={(insurer) => set({ insurer })} />
            <AppText weight="bold">{t('policies.crop')}</AppText>
            {cropChoices.map((id) => (
              <ChoiceRow key={id} testID={`policy-crop-${id}`} label={cropName(id) ?? id} selected={draft.cropId === id} onPress={() => set({ cropId: id })} />
            ))}
            {!allCrops && mine.length ? <BigButton testID="policy-crop-more" label={t('policies.otherCrop')} icon="sprout-outline" variant="secondary" onPress={() => setAllCrops(true)} /> : null}
            <AppText weight="bold">{t('policies.season')}</AppText>
            <View className="gap-2">
              {SEASONS.map((s) => (
                <ChoiceRow key={s} testID={`policy-season-${s}`} label={t(`policies.seasonName.${s}`)} selected={draft.season === s} onPress={() => set({ season: s })} />
              ))}
            </View>
            <TextField testID="policy-year" label={t('policies.year')} value={draft.year} keyboardType="numeric" maxLength={4} onChangeText={(year) => set({ year })} />
            <TextField testID="policy-sum" label={t('policies.sumLabel')} value={draft.sumInsured} keyboardType="numeric" maxLength={11} onChangeText={(sumInsured) => set({ sumInsured })} />
            <TextField testID="policy-premium" label={t('policies.premiumLabel')} value={draft.premium} keyboardType="numeric" maxLength={10} onChangeText={(premium) => set({ premium })} />
            <TextField testID="policy-expiry" label={t('policies.expiryLabel')} value={draft.expiry} maxLength={10} placeholder="2027-04-30" onChangeText={(expiry) => set({ expiry })} />
            {error ? (
              <AppText tone="danger" testID="policy-error">
                {error}
              </AppText>
            ) : null}
            <BigButton testID="policy-save" label={t('policies.save')} icon="content-save-outline" loading={busy} disabled={busy} onPress={() => void save()} />
          </Card>
        ) : (
          <BigButton testID="policies-add" label={t('policies.add')} icon="plus" onPress={() => setAdding(true)} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
