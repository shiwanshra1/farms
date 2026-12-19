import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, ChoiceRow, Skeleton, TextField } from '@/components';
import { AGENT_REQUEST_TYPES, type AgentFarmer, type AgentRequestType } from '@/features/agent/agent';
import { loadFarmerForAgent, raiseRequest } from '@/features/agent/api';

/**
 * A05 Raise request for a farmer: booking help (labour, machines, expert), scheme or insurance help,
 * a setup survey or selling land. The team gets it like the farmer's own (email); the map link is
 * where the agent stands. Cost: 1 read + 1 write.
 */
export default function RaiseRequest() {
  const { t } = useT();
  const { farmerId } = useLocalSearchParams<{ farmerId: string }>();
  const [farmer, setFarmer] = useState<AgentFarmer | null | undefined>(undefined);
  const [type, setType] = useState<AgentRequestType | null>(null);
  const [details, setDetails] = useState('');
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (farmerId) loadFarmerForAgent(farmerId).then(setFarmer, () => setFarmer(null));
  }, [farmerId]);

  const send = async () => {
    if (!farmer || !type) return setNote({ text: t('agent.err.type'), ok: false });
    if (!farmer.phone) return setNote({ text: t('agent.err.noPhone'), ok: false });
    setBusy(true);
    const r = await raiseRequest({ ...farmer, phone: farmer.phone }, type, details).catch(() => null);
    setBusy(false);
    if (r === 'no_location') return setNote({ text: t('agent.err.location'), ok: false });
    if (r === null) return setNote({ text: t('agent.err.save'), ok: false });
    setNote({ text: r === 'sent' ? t('agent.requestSent') : t('agent.requestLater'), ok: true });
    setTimeout(() => router.back(), 1200);
  };

  if (farmer === undefined) return <Skeleton lines={4} />;
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="agent-raise" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('agent.raise')}
        </AppText>
        {farmer ? <AppText tone="muted">{`${farmer.name} · ${farmer.villageName}`}</AppText> : null}
        {AGENT_REQUEST_TYPES.map((k) => (
          <ChoiceRow key={k} testID={`agent-type-${k}`} label={t(`agent.requestType.${k}`)} selected={type === k} onPress={() => setType(k)} />
        ))}
        <TextField testID="agent-raise-details" label={t('agent.details')} value={details} maxLength={500} onChangeText={setDetails} />
        {note ? (
          <AppText tone={note.ok ? 'success' : 'danger'} testID="agent-raise-note">
            {note.text}
          </AppText>
        ) : null}
        <BigButton testID="agent-raise-send" label={t('agent.send')} icon="send" loading={busy} disabled={busy || !farmer} onPress={() => void send()} />
      </ScrollView>
    </SafeAreaView>
  );
}
