import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { ContentBundle } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { agentZones } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { buildNewFarmer, type NewFarmerForm } from '@/features/agent/agent';
import { saveNewFarmer } from '@/features/agent/api';

const blank = (village: string, districtId: string | null, language: NewFarmerForm['language']): NewFarmerForm => ({ name: '', phone: '', villageName: village, districtId, smartphone: null, language, agreed: false });

/**
 * A02 Add farmer (and A06: the same form with the village filled in, again and again). The agent
 * plays the notice, the farmer agrees out loud, the agent is the witness; the farmer, that consent
 * and the phone index are saved together (rules refuse a farmer without it). The farmer confirms
 * later by sending HAAN on WhatsApp. Cost: 2–3 writes per farmer.
 */
export default function AddFarmer() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const params = useLocalSearchParams<{ village?: string; group?: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [districts, setDistricts] = useState<ContentBundle['districts']>([]);
  const [form, setForm] = useState<NewFarmerForm>(() => blank(params.village ?? '', null, lang));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<string[]>([]);

  useEffect(() => {
    loadContent().then(
      (c) => setDistricts(c.bundle.districts),
      () => setDistricts([]),
    );
  }, []);

  const set = (patch: Partial<NewFarmerForm>) => setForm((f) => ({ ...f, ...patch }));
  const save = async () => {
    if (!user) return;
    const zones = (await agentZones(user)) ?? [];
    const r = buildNewFarmer(form, { uid: user.uid, zones }, (id) => districts.find((d) => d.id === id)?.stateId ?? null, new Date(), Math.random().toString(36).slice(2, 8));
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setBusy(true);
    try {
      await saveNewFarmer(r.write);
      setAdded((a) => [...a, form.name.trim()]);
      // Group onboarding keeps the village and district for the next farmer.
      setForm(blank(form.villageName, form.districtId, form.language));
    } catch {
      setError(t('agent.err.save'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="agent-add-farmer" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('agent.add')}
        </AppText>
        {params.group ? <AppText tone="muted" testID="agent-add-group">{t('agent.groupName', { name: params.group })}</AppText> : null}
        {added.length ? (
          <AppText testID="agent-added" tone="success">
            {t('agent.added', { count: added.length, name: added[added.length - 1] ?? '' })}
          </AppText>
        ) : null}
        <TextField testID="agent-name" label={t('agent.name')} value={form.name} maxLength={80} onChangeText={(name) => set({ name })} />
        <TextField testID="agent-phone" label={t('agent.phone')} value={form.phone} keyboardType="phone-pad" maxLength={16} onChangeText={(phone) => set({ phone })} />
        <TextField testID="agent-village" label={t('agent.village')} value={form.villageName} maxLength={120} onChangeText={(villageName) => set({ villageName })} />
        <Card title={t('agent.district')} speak={t('agent.district')}>
          {districts.map((d) => (
            <ChoiceRow key={d.id} testID={`agent-district-${d.id}`} label={localName(d.name, chain)} selected={form.districtId === d.id} onPress={() => set({ districtId: d.id })} />
          ))}
        </Card>
        <Card title={t('agent.smartphone')} speak={t('agent.smartphone')}>
          <ChoiceRow testID="agent-smartphone-yes" label={t('agent.yes')} selected={form.smartphone === true} onPress={() => set({ smartphone: true })} />
          <ChoiceRow testID="agent-smartphone-no" label={t('agent.no')} selected={form.smartphone === false} onPress={() => set({ smartphone: false })} />
        </Card>
        <Card testID="agent-notice" title={t('agent.notice')} speak={t('agent.noticeText')}>
          <AppText>{t('agent.noticeText')}</AppText>
          <AppText tone="muted">{t('agent.playHint')}</AppText>
          <ChoiceRow testID="agent-agreed" label={t('agent.agreed')} selected={form.agreed} onPress={() => set({ agreed: !form.agreed })} />
          <AppText tone="muted">{t('agent.haan')}</AppText>
        </Card>
        {error ? (
          <AppText tone="danger" testID="agent-error">
            {error}
          </AppText>
        ) : null}
        <BigButton testID="agent-save" label={added.length ? t('agent.saveNext') : t('agent.save')} icon="account-check-outline" loading={busy} disabled={busy} onPress={() => void save()} />
        {added.length ? <BigButton testID="agent-finish" label={t('agent.finish')} icon="check-all" variant="secondary" onPress={() => router.back()} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
