import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LANGUAGES, type LanguageCode } from '@anvaddya/shared';
import { color } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';
import { AppText, Icon, SpeakerButton, tap } from '@/components';

/**
 * Device language first, then Hindi and English, then the rest. We use the phone's language,
 * not GPS, so nothing about the farmer is collected before the privacy notice (proposed decision).
 */
export function orderLanguages(deviceLocale: string | undefined): LanguageCode[] {
  const device = deviceLocale?.slice(0, 2).toLowerCase();
  const all = LANGUAGES.map((l) => l.code);
  const first = all.filter((c) => c === device);
  const rest = (['hi', 'en'] as LanguageCode[]).filter((c) => c !== device);
  return [...first, ...rest, ...all.filter((c) => !first.includes(c) && !rest.includes(c))];
}

function deviceLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

/** F01: one tile per language with a speaker; saved on the device before login. */
export default function LanguageScreen() {
  const { lang, chosen, setLang, t } = useT();

  function pick(code: LanguageCode) {
    setLang(code);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-3 p-4 pb-12">
        <AppText variant="headline" weight="bold">
          {t('onboarding.chooseLanguage')}
        </AppText>
        <AppText tone="muted">{t('start.languageHint')}</AppText>
        {orderLanguages(deviceLocale()).map((code) => {
          const info = LANGUAGES.find((l) => l.code === code)!;
          const selected = chosen && code === lang;
          return (
            <View key={code} className={`flex-row items-center gap-3 rounded-card border-2 bg-surface p-3 ${selected ? 'border-primary' : 'border-border'}`}>
              <Pressable
                testID={`language-${code}`}
                onPress={() => pick(code)}
                accessibilityRole="button"
                accessibilityLabel={`${info.native}, ${info.name}`}
                accessibilityState={{ selected }}
                style={tap}
                className="flex-1 flex-row items-center gap-3"
              >
                <Icon name={selected ? 'check-circle' : 'circle-outline'} size={28} color={selected ? color.primary : color.inkSubtle} />
                <View className="flex-1">
                  <AppText variant="title" weight="bold" lang={code}>
                    {info.native}
                  </AppText>
                  {info.native !== info.name ? (
                    <AppText variant="caption" tone="muted" lang="en">
                      {info.name}
                    </AppText>
                  ) : null}
                </View>
              </Pressable>
              <SpeakerButton text={info.native} language={code} testID={`speak-${code}`} />
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
