import { useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, TextField } from '@/components';

/** A06 Group onboarding: the village (and FPO) once, then add farmers one after another with it filled in. */
export default function GroupOnboarding() {
  const { t } = useT();
  const [village, setVillage] = useState('');
  const [fpo, setFpo] = useState('');
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="agent-group-screen" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t('agent.group')}
        </AppText>
        <AppText tone="muted">{t('agent.groupIntro')}</AppText>
        <TextField testID="agent-group-village" label={t('agent.village')} value={village} maxLength={120} onChangeText={setVillage} />
        <TextField testID="agent-group-fpo" label={t('agent.fpo')} value={fpo} maxLength={80} onChangeText={setFpo} />
        <BigButton
          testID="agent-group-start"
          label={t('agent.groupStart')}
          icon="account-multiple-plus-outline"
          disabled={!village.trim()}
          onPress={() => router.push({ pathname: '/agent/add-farmer', params: { village: village.trim(), ...(fpo.trim() ? { group: fpo.trim() } : {}) } })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
