import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { istToday } from '@/features/plan/plan';
import { loadPlots, type SavedPlot } from '@/features/plots/api';
import { farmerPlace } from '@/features/profile/api';
import { nextDays } from '@/features/requests/requests';
import { requestSurvey } from '@/features/setup/api';
import { buildSurvey, emptySurvey, isSetupKind, toggleDate, type SurveyForm } from '@/features/setup/setup';

/** A29 Ask for a survey: field, up to 3 good days, a note. 1 write (queued when offline). */
export default function NewSetupScreen() {
  const { t } = useT();
  const { kind = '' } = useLocalSearchParams<{ kind: string }>();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [plots, setPlots] = useState<SavedPlot[]>([]);
  const [form, setForm] = useState<SurveyForm>(emptySurvey);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      setFarmerId(id);
      if (!id) return;
      const [p, list] = await Promise.all([farmerPlace(id).catch(() => null), loadPlots(id).catch(() => [])]);
      setZoneId(p?.zoneId ?? null);
      setPlots(list);
    })();
  }, [user?.uid]);

  if (!isSetupKind(kind)) return null;
  const name = t(`setup.kinds.${kind}`);

  const send = async () => {
    if (!farmerId) return;
    setState('sending');
    try {
      const id = await requestSurvey(buildSurvey(kind, form, { farmerId, zoneId }));
      setState('sent');
      router.replace({ pathname: '/setup/project/[id]', params: { id } });
    } catch {
      setState('failed');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="setup-new" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('setup.newTitle', { name })}
        </AppText>
        {plots.length ? (
          <Card title={t('setup.which')} speak={t('setup.which')}>
            {plots.map((p) => (
              <ChoiceRow key={p.id} testID={`setup-plot-${p.id}`} label={p.name} selected={form.plotId === p.id} onPress={() => setForm((f) => ({ ...f, plotId: p.id }))} />
            ))}
            <ChoiceRow testID="setup-plot-none" label={t('setup.noPlot')} selected={form.plotId === null} onPress={() => setForm((f) => ({ ...f, plotId: null }))} />
          </Card>
        ) : null}
        <Card title={t('setup.dates')} speak={t('setup.dates')}>
          {nextDays(istToday(), 10).slice(1).map((d) => (
            <ChoiceRow key={d} kind="checkbox" testID={`setup-date-${d}`} label={d.slice(5).split('-').reverse().join('/')} selected={form.dates.includes(d)} onPress={() => setForm((f) => ({ ...f, dates: toggleDate(f.dates, d) }))} />
          ))}
        </Card>
        <TextField testID="setup-notes" label={t('setup.notes')} value={form.notes} maxLength={500} onChangeText={(notes) => setForm((f) => ({ ...f, notes }))} />
        {!farmerId && user ? <AppText tone="muted">{t('setup.noFarmer')}</AppText> : null}
        {state === 'failed' ? (
          <AppText testID="setup-send-failed" tone="danger">
            {t('setup.sendFailed')}
          </AppText>
        ) : null}
        <BigButton testID="setup-send" label={state === 'sending' ? t('setup.sending') : t('setup.send')} icon="send" loading={state === 'sending'} disabled={!farmerId || state === 'sending'} onPress={() => void send()} />
      </ScrollView>
    </SafeAreaView>
  );
}
