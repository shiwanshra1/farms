import { View } from 'react-native';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/** Icon + value + unit over the sky, e.g. 🌡 24°. `label` is what a screen reader says. */
export function WeatherChip({ icon, value, label, testID }: { icon: IconName; value: string; label: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={label} className="flex-row items-center gap-1 rounded-chip bg-surface px-3 py-1" style={{ opacity: 0.94 }}>
      <Icon name={icon} size={18} color={color.primary} />
      <AppText variant="label" weight="bold">
        {value}
      </AppText>
    </View>
  );
}
