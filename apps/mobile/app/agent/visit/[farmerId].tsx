import { useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VISIT_PURPOSES } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { istToday } from '@/features/plan/plan';
import { buildVisit, type VisitForm } from '@/features/agent/agent';
import { saveVisit } from '@/features/agent/api';

/** A04 Log visit: purpose, notes, outcome, next visit date → 1 log doc on the farmer. */
export default function LogVisit() {
  const { t } = useT();
  const { farmerId, name } = useLocalSearchParams<{ farmerId: string; name?: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [v, setV] = useState<VisitForm>({ purpose: null, note: '', outcome: '', nextVisitOn: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<VisitForm>) => setV((x) => ({ ...x, ...patch }));

  const save = async () => {
    if (!user || !farmerId) return;
    const r = buildVisit(v, user.uid, istToday());
    if (!r.ok) return setError(t(r.error));
    setBusy(true);
    try {
      await saveVisit(farmerId, r.doc);
      router.back();
    } catch {
      setError(t('agent.err.save'));
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="agent-visit" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('agent.logVisit')}
        </AppText>
        {name ? <AppText tone="muted">{name}</AppText> : null}
        <AppText weight="bold">{t('agent.purpose')}</AppText>
        {VISIT_PURPOSES.map((p) => (
          <ChoiceRow key={p} testID={`agent-purpose-${p}`} label={t(`agent.purposeName.${p}`)} selected={v.purpose === p} onPress={() => set({ purpose: p })} />
        ))}
        <TextField testID="agent-visit-note" label={t('agent.notes')} value={v.note} maxLength={500} onChangeText={(note) => set({ note })} />
        <TextField testID="agent-visit-outcome" label={t('agent.outcome')} value={v.outcome} maxLength={300} onChangeText={(outcome) => set({ outcome })} />
        <TextField testID="agent-visit-next" label={t('agent.nextVisit')} value={v.nextVisitOn} maxLength={10} placeholder="2027-01-05" onChangeText={(nextVisitOn) => set({ nextVisitOn })} />
        {error ? (
          <AppText tone="danger" testID="agent-visit-error">
            {error}
          </AppText>
        ) : null}
        <BigButton testID="agent-visit-save" label={t('agent.saveVisit')} icon="content-save-outline" loading={busy} disabled={busy} onPress={() => void save()} />
      </ScrollView>
    </SafeAreaView>
  );
}
