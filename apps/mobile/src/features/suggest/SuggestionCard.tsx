import { View, useWindowDimensions } from 'react-native';
import { router, type Href } from 'expo-router';
import type { Suggestion } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { useSettings } from '@/features/settings/settings';
import { AppText, Icon, PressScale, SpeakerButton } from '@/components';
import { color } from '@/theme';
import { suggestionText, SUGGEST_ICON, type SuggestNames } from './text';

/**
 * One suggestion as a compact row (UX 1.1 §11): icon disc (tap it to hear the card) · title + one
 * line · action pill. `lead` paints the first one deep navy. Narrow screens put the pill under the text.
 */
export function SuggestionCard({ s, names, testID, lead }: { s: Suggestion; names: SuggestNames; testID?: string; lead?: boolean }) {
  const { t } = useT();
  const { settings } = useSettings();
  const { width } = useWindowDimensions();
  const narrow = width < 360;
  const text = suggestionText(t, s, names);
  const id = testID ?? `suggestion-${s.kind}`;
  const ink = lead ? color.onHeader : color.ink;
  const disc = lead ? 'rgba(255,255,255,0.16)' : color.primarySoft;
  const action =
    s.action && text.action ? (
      // Routes come from the Worker's rules: fixed paths of this app.
      <PressScale testID={`${id}-action`} onPress={() => router.push(s.action!.route as Href)} accessibilityRole="button" accessibilityLabel={text.action} className={`min-h-11 flex-row items-center gap-1 self-start rounded-chip px-3 ${lead ? 'bg-surface' : 'border border-primary bg-surface'}`}>
        <AppText variant="caption" weight="bold" tone="primary" numberOfLines={1}>
          {text.action}
        </AppText>
        <Icon name="chevron-right" size={16} color={color.primary} />
      </PressScale>
    ) : null;
  return (
    <View testID={id} className={`gap-2 rounded-tile px-3 py-3 ${lead ? 'bg-header' : 'border border-border bg-surface'}`} style={{ borderCurve: 'continuous' }}>
      <View className="flex-row items-center gap-3">
        {settings.voice ? (
          <View className="rounded-tile" style={{ backgroundColor: disc }}>
            <SpeakerButton testID={`${id}-speak`} text={`${text.title}. ${text.body}`} icon={SUGGEST_ICON[s.kind]} tint={lead ? color.onHeader : color.primary} className="h-14 w-14 items-center justify-center rounded-tile" />
          </View>
        ) : (
          <View className="h-14 w-14 items-center justify-center rounded-tile" style={{ backgroundColor: disc }}>
            <Icon name={SUGGEST_ICON[s.kind]} size={24} color={lead ? color.onHeader : color.primary} />
          </View>
        )}
        <View className="flex-1">
          <AppText weight="bold" numberOfLines={1} style={{ color: ink }}>
            {text.title}
          </AppText>
          <AppText variant="caption" numberOfLines={2} style={{ color: ink, opacity: lead ? 0.85 : 0.75 }}>
            {text.body}
          </AppText>
        </View>
        {!narrow ? action : null}
      </View>
      {narrow ? <View className="pl-16">{action}</View> : null}
    </View>
  );
}
