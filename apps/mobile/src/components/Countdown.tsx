import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { color } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/**
 * "Spray in 3 days" with a small ring showing days left out of the task interval (UX 1.1 §3.3).
 * `text` is the full sentence (from i18n); the ring is decoration.
 */
export function Countdown({ icon, text, daysLeft, interval, testID }: { icon: IconName; text: string; daysLeft: number; interval: number; testID?: string }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const share = interval > 0 ? Math.min(1, Math.max(0, daysLeft / interval)) : 0;
  const due = daysLeft <= 0;
  return (
    <View testID={testID} accessible accessibilityLabel={text} className={`flex-1 items-center gap-1 rounded-tile p-2 ${due ? 'bg-peach' : 'bg-surface-muted'}`}>
      <View style={{ width: 48, height: 48 }} className="items-center justify-center">
        <Svg width={48} height={48} style={{ position: 'absolute' }}>
          <Circle cx={24} cy={24} r={r} stroke={color.border} strokeWidth={4} fill="none" />
          <Circle cx={24} cy={24} r={r} stroke={due ? color.danger : color.primary} strokeWidth={4} fill="none" strokeDasharray={`${c * share} ${c}`} strokeLinecap="round" rotation={-90} origin="24, 24" />
        </Svg>
        <Icon name={icon} size={22} color={due ? color.danger : color.primary} />
      </View>
      <AppText variant="caption" weight="medium" className="text-center">
        {text}
      </AppText>
    </View>
  );
}
