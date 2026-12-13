import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { Suggestion } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Card, ExploreLink, Icon } from '@/components';
import { color } from '@/theme';
import { suggestionText, SUGGEST_ICON, type SuggestNames } from './text';

/** One suggestion (UX 1.1 §11): icon + words, a speaker, and its action link. */
export function SuggestionCard({ s, names, testID }: { s: Suggestion; names: SuggestNames; testID?: string }) {
  const { t } = useT();
  const text = suggestionText(t, s, names);
  const id = testID ?? `suggestion-${s.kind}`;
  return (
    <Card testID={id} speak={`${text.title}. ${text.body}`}>
      <View className="flex-row items-start gap-3">
        <Icon name={SUGGEST_ICON[s.kind]} size={28} color={color.primary} />
        <View className="flex-1 gap-1">
          <AppText weight="bold">{text.title}</AppText>
          <AppText>{text.body}</AppText>
        </View>
      </View>
      {s.action && text.action ? (
        // Routes come from the Worker's rules: fixed paths of this app.
        <ExploreLink testID={`${id}-action`} label={text.action} onPress={() => router.push(s.action!.route as Href)} />
      ) : null}
    </Card>
  );
}
