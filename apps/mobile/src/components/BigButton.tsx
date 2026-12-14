import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { color } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressScale } from './motion/PressScale';
import { SuccessCheck } from './motion/SuccessCheck';
import { useShake } from './motion/useShake';
import { tap } from './tap';

type Variant = 'primary' | 'secondary' | 'todo' | 'danger';

const BOX: Record<Variant, string> = {
  primary: 'bg-primary',
  secondary: 'border-2 border-primary bg-surface',
  todo: 'bg-todo',
  danger: 'bg-danger',
};
const FG: Record<Variant, { tone: 'inverse' | 'primary' | 'onTodo'; icon: string }> = {
  primary: { tone: 'inverse', icon: color.onPrimary },
  secondary: { tone: 'primary', icon: color.primary },
  todo: { tone: 'onTodo', icon: color.onTodo },
  danger: { tone: 'inverse', icon: color.onDanger },
};

export interface BigButtonProps {
  /** One word where possible (PRD §5.3). */
  label: string;
  icon: IconName;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  /** Why it is disabled: tapping the grey button shows this instead of doing nothing. */
  disabledReason?: string;
  loading?: boolean;
  /** Flashes the success tick (circle, then check) in place of the icon. */
  done?: boolean;
  /** Label shown with the tick, e.g. "Sent". */
  doneLabel?: string;
  testID?: string;
}

/** Full-width button: icon + word, at least 56 dp; sinks when pressed, spinner then tick. */
export function BigButton({ label, icon, onPress, variant = 'primary', disabled, disabledReason, loading, done, doneLabel, testID }: BigButtonProps) {
  const fg = FG[variant];
  const { style: shakeStyle, shake } = useShake();
  const [reason, setReason] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    if (done) haptic('success');
  }, [done]);
  const explain = !!disabled && !!disabledReason;
  const press = () => {
    if (explain) {
      shake();
      setReason(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setReason(false), 3000);
      return;
    }
    onPress?.();
  };
  const off = (disabled && !explain) || loading || done;
  return (
    <View>
      <Animated.View style={shakeStyle}>
        <PressScale
          testID={testID}
          onPress={press}
          disabled={off}
          accessibilityRole="button"
          accessibilityLabel={done && doneLabel ? doneLabel : label}
          accessibilityHint={explain ? disabledReason : undefined}
          accessibilityState={{ disabled: (!!disabled && !explain) || !!loading, busy: !!loading }}
          style={[tap, disabled ? { opacity: 0.45 } : null]}
          className={`flex-row items-center justify-center gap-3 rounded-button px-6 ${BOX[variant]}`}
        >
          <View>{loading ? <ActivityIndicator color={fg.icon} /> : done ? <SuccessCheck size={26} tint={fg.icon} /> : <Icon name={icon} size={26} color={fg.icon} />}</View>
          <AppText variant="bodyLg" weight="bold" tone={fg.tone}>
            {done && doneLabel ? doneLabel : label}
          </AppText>
        </PressScale>
      </Animated.View>
      {reason && disabledReason ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} className="mt-2 flex-row items-center gap-2 px-1">
          <Icon name="information-outline" size={18} color={color.inkMuted} />
          <AppText variant="caption" tone="muted" className="flex-1">
            {disabledReason}
          </AppText>
        </Animated.View>
      ) : null}
    </View>
  );
}
