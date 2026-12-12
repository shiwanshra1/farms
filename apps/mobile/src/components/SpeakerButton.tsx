import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import * as Speech from 'expo-speech';
import { color } from '@anvaddya/tokens';
import { speechLanguage, useT, type AppLanguage } from '@/i18n/context';
import { Icon } from './Icon';
import { tap } from './tap';

/**
 * Reads text aloud with on-device text-to-speech (PRD §6.10). Later steps play recorded audio
 * from the content bundle first and fall back to this.
 */
export function SpeakerButton({ text, language, testID }: { text: string; language?: AppLanguage; testID?: string }) {
  const { lang: uiLang, t } = useT();
  const lang = language ?? uiLang;
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => void Speech.stop(), []);

  function toggle() {
    if (speaking) {
      void Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    Speech.speak(text, {
      language: speechLanguage(lang),
      rate: 0.9,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  }

  return (
    <Pressable
      testID={testID}
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={speaking ? t('ui.stop') : t('ui.listen')}
      accessibilityState={{ busy: speaking }}
      hitSlop={4}
      style={tap}
      className="items-center justify-center rounded-pill bg-primary-soft active:bg-leaf-100"
    >
      <Icon name={speaking ? 'stop-circle-outline' : 'volume-high'} size={28} color={color.primary} />
    </Pressable>
  );
}
