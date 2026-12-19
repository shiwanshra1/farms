import { Pressable } from 'react-native';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { tap } from './tap';

/** A small pick-one pill, 56 dp tall. The chosen one gets a tick as well as the colour. */
export function Chip({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      style={tap}
      className={`flex-row items-center gap-1 rounded-chip border-2 px-4 ${selected ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
    >
      {selected ? <Icon name="check" size={20} color={color.primary} /> : null}
      <AppText weight={selected ? 'bold' : 'regular'}>{label}</AppText>
    </Pressable>
  );
}
