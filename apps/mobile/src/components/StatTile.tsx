import { View } from 'react-native';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/** Label, big value and an optional change with arrow + word (never colour alone). */
export function StatTile({ label, value, delta, testID }: { label: string; value: string; delta?: { dir: 'up' | 'down' | 'flat'; text: string }; testID?: string }) {
  const tone = delta?.dir === 'up' ? 'success' : delta?.dir === 'down' ? 'danger' : 'muted';
  const icon = delta?.dir === 'up' ? 'arrow-up' : delta?.dir === 'down' ? 'arrow-down' : 'arrow-right';
  const iconColor = delta?.dir === 'up' ? color.success : delta?.dir === 'down' ? color.danger : color.inkMuted;
  return (
    <View testID={testID} accessible accessibilityLabel={[label, value, delta?.text].filter(Boolean).join(', ')} className="flex-1 gap-1 rounded-card border border-border bg-surface p-3">
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="title" weight="bold">
        {value}
      </AppText>
      {delta ? (
        <View className="flex-row items-center gap-1">
          <Icon name={icon} size={16} color={iconColor} />
          <AppText variant="caption" weight="medium" tone={tone}>
            {delta.text}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
