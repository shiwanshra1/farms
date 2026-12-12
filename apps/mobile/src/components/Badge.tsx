import { View } from 'react-native';
import { color } from '@anvaddya/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type BadgeTone = 'neutral' | 'todo' | 'success' | 'weather' | 'danger' | 'soon';

const STYLE: Record<BadgeTone, { box: string; icon: IconName; iconColor: string }> = {
  neutral: { box: 'bg-surface-sunken', icon: 'information-outline', iconColor: color.inkMuted },
  todo: { box: 'bg-todo-soft', icon: 'clipboard-check-outline', iconColor: color.onTodo },
  success: { box: 'bg-success-soft', icon: 'check-circle-outline', iconColor: color.success },
  weather: { box: 'bg-weather-soft', icon: 'weather-pouring', iconColor: color.weather },
  danger: { box: 'bg-danger-soft', icon: 'alert-octagon-outline', iconColor: color.danger },
  soon: { box: 'bg-surface-sunken', icon: 'clock-outline', iconColor: color.inkMuted },
};

/** Small status label: always an icon and a word, never colour alone. Not tappable. */
export function Badge({ label, tone = 'neutral', icon, center, testID }: { label: string; tone?: BadgeTone; icon?: IconName; center?: boolean; testID?: string }) {
  const s = STYLE[tone];
  return (
    <View testID={testID} accessibilityRole="text" className={`flex-row items-center gap-1 ${center ? 'self-center' : 'self-start'} rounded-pill px-3 py-1 ${s.box}`}>
      <Icon name={icon ?? s.icon} size={16} color={s.iconColor} />
      <AppText variant="caption" weight="medium">
        {label}
      </AppText>
    </View>
  );
}
