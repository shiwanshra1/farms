import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import * as Speech from 'expo-speech';
import { color } from '@/theme';
import { speechLanguage, useT, type AppLanguage } from '@/i18n/context';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

/**
 * Reads text aloud with on-device text-to-speech (PRD §6.10). Later steps play recorded audio
 * from the content bundle first and fall back to this.
 */
/** `icon`/`tint`/`className` let a card's own icon disc be its speaker (tap the icon to hear it). */
export function SpeakerButton({ text, language, testID, icon, tint, className }: { text: string; language?: AppLanguage; testID?: string; icon?: IconName; tint?: string; className?: string }) {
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
      accessibilityHint={icon ? text : undefined}
      accessibilityState={{ busy: speaking }}
      hitSlop={4}
      style={tap}
      className={className ?? 'items-center justify-center rounded-pill bg-primary-soft active:bg-rain'}
    >
      <Icon name={speaking ? 'stop-circle-outline' : (icon ?? 'volume-high')} size={icon ? 24 : 28} color={tint ?? color.primary} />
    </Pressable>
  );
}
