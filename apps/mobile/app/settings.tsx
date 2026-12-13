import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, Card, ChoiceRow, SwitchRow } from '@/components';
import { REMINDER_HOURS, useSettings } from '@/features/settings/settings';
import { requestReminderSync } from '@/features/alerts/RemindersSync';

const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** P01 App + Notifications settings (UX 1.1 §5.8): all on this phone (AsyncStorage), no Firestore. */
export default function SettingsScreen() {
  const { t } = useT();
  const { settings, update } = useSettings();
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="settings" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('appSettings.title')}</AppText>
        <AppText tone="muted">{t('appSettings.localOnly')}</AppText>

        <Card title={t('appSettings.textSize')} speak={t('appSettings.textSize')}>
          <View className="flex-row gap-2">
            {(['normal', 'large'] as const).map((v) => (
              <View key={v} className="flex-1">
                <ChoiceRow
                  testID={`settings-text-${v}`}
                  label={t(`appSettings.${v}`)}
                  selected={settings.textSize === v}
                  onPress={() => update({ textSize: v })}
                />
              </View>
            ))}
          </View>
          <AppText testID="settings-sample">{t('appSettings.sample')}</AppText>
        </Card>

        <Card
          title={t('appSettings.reminderTime')}
          speak={`${t('appSettings.reminderTime')} ${hourLabel(settings.reminderHour)}`}
        >
          <View className="flex-row flex-wrap gap-2">
            {REMINDER_HOURS.map((h) => (
              <View key={h} className="min-w-[22%] flex-1">
                <ChoiceRow
                  testID={`settings-hour-${h}`}
                  label={hourLabel(h)}
                  selected={settings.reminderHour === h}
                  onPress={() => {
                    update({ reminderHour: h });
                    // Reschedule the phone's task reminders at the new hour.
                    requestReminderSync();
                  }}
                />
              </View>
            ))}
          </View>
        </Card>

        <Card title={t('appSettings.units')} speak={t('appSettings.units')}>
          <View className="flex-row gap-2">
            {(['local', 'acre'] as const).map((v) => (
              <View key={v} className="flex-1">
                <ChoiceRow
                  testID={`settings-units-${v}`}
                  label={t(v === 'local' ? 'appSettings.unitLocal' : 'appSettings.unitAcre')}
                  selected={settings.units === v}
                  onPress={() => update({ units: v })}
                />
              </View>
            ))}
          </View>
        </Card>

        <SwitchRow
          testID="settings-voice"
          icon="volume-high"
          label={t('appSettings.voice')}
          value={settings.voice}
          onChange={(v) => update({ voice: v })}
        />
        <SwitchRow
          testID="settings-motion"
          icon="motion-pause-outline"
          label={t('appSettings.reduceMotion')}
          value={settings.reduceMotion}
          onChange={(v) => update({ reduceMotion: v })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
