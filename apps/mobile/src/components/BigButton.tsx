import { ActivityIndicator, Pressable, View } from 'react-native';
import { color } from '@anvaddya/tokens';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { tap } from './tap';

type Variant = 'primary' | 'secondary' | 'todo' | 'danger';

const BOX: Record<Variant, string> = {
  primary: 'bg-primary active:bg-primary-pressed',
  secondary: 'border-2 border-primary bg-surface active:bg-primary-soft',
  todo: 'bg-todo active:bg-turmeric-500',
  danger: 'bg-danger active:bg-danger-700',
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
  loading?: boolean;
  testID?: string;
}

/** Full-width button: icon + word, at least 56 dp tall. */
export function BigButton({ label, icon, onPress, variant = 'primary', disabled, loading, testID }: BigButtonProps) {
  const off = disabled || loading;
  const fg = FG[variant];
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={[tap, off ? { opacity: 0.5 } : null]}
      className={`flex-row items-center justify-center gap-3 rounded-pill px-6 ${BOX[variant]}`}
    >
      <View>{loading ? <ActivityIndicator color={fg.icon} /> : <Icon name={icon} size={26} color={fg.icon} />}</View>
      <AppText variant="bodyLg" weight="bold" tone={fg.tone}>
        {label}
      </AppText>
    </Pressable>
  );
}
