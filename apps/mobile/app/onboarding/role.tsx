import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, IconTile, SpeakerButton } from '@/components';
import { saveSignUpAs, type SignUpChoice } from '@/features/onboarding/storage';

const CHOICES: { as: SignUpChoice; icon: 'sprout' | 'basket-outline' | 'account-hard-hat' }[] = [
  { as: 'farmer', icon: 'sprout' },
  { as: 'buyer', icon: 'basket-outline' },
  { as: 'worker', icon: 'account-hard-hat' },
];

/** A39: Who are you? Farmer, buyer, or farm worker / machine owner. Asked once, before sign-in. */
export default function RoleScreen() {
  const { t } = useT();
  const pick = async (as: SignUpChoice) => {
    await saveSignUpAs(as);
    router.replace('/onboarding/consent');
  };
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="role-screen" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" weight="bold" accessibilityRole="header">
          {t('role.title')}
        </AppText>
        <AppText tone="muted">{t('role.hint')}</AppText>
        <SpeakerButton testID="role-speak" text={[t('role.title'), ...CHOICES.map((c) => `${t(`role.${c.as}`)}: ${t(`role.${c.as}Body`)}`)].join('. ')} />
        {CHOICES.map((c) => (
          <IconTile key={c.as} testID={`role-${c.as}`} icon={c.icon} label={t(`role.${c.as}`)} description={t(`role.${c.as}Body`)} onPress={() => void pick(c.as)} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
