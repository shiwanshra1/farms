import { Pressable, View } from 'react-native';
import { color } from '@anvaddya/tokens';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { tap } from './tap';

export interface ChoiceRowProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** `radio`: one of a list. `checkbox`: a yes/no box. */
  kind?: 'radio' | 'checkbox';
  testID?: string;
}

/** A whole-row choice. The tick or filled circle is drawn as well as the colour (never colour alone). */
export function ChoiceRow({ label, selected, onPress, kind = 'radio', testID }: ChoiceRowProps) {
  const icon =
    kind === 'radio'
      ? selected
        ? 'radiobox-marked'
        : 'radiobox-blank'
      : selected
        ? 'checkbox-marked'
        : 'checkbox-blank-outline';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={kind}
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      style={tap}
      className={`flex-row items-center gap-3 rounded-lg border-2 px-4 py-2 ${selected ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
    >
      <Icon name={icon} size={28} color={selected ? color.primary : color.inkMuted} />
      <View className="flex-1">
        <AppText weight={selected ? 'bold' : 'regular'}>{label}</AppText>
      </View>
    </Pressable>
  );
}
