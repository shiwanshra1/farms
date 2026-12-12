import { Pressable } from 'react-native';
import { color } from '@anvaddya/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

export interface IconWordProps {
  icon: IconName;
  /** One word. */
  word: string;
  onPress?: () => void;
  /** Shown as a small "Coming soon" style badge under the word, e.g. for later-phase tiles. */
  note?: string;
  testID?: string;
}

/** Square tile for grids (services, quick actions): big icon over one word. */
export function IconWord({ icon, word, onPress, note, testID }: IconWordProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={note ? `${word}, ${note}` : word}
      style={[tap, { minWidth: 96, minHeight: 96 }]}
      className="items-center justify-center gap-2 rounded-lg border border-border bg-surface p-3 active:bg-primary-soft"
    >
      <Icon name={icon} size={36} color={color.primary} />
      <AppText variant="label" weight="medium" className="text-center">
        {word}
      </AppText>
      {note ? (
        <AppText variant="caption" tone="muted">
          {note}
        </AppText>
      ) : null}
    </Pressable>
  );
}
