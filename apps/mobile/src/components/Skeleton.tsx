import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { motion } from '@/theme';
import { useT } from '@/i18n/context';
import { useReduceMotion } from './useReduceMotion';

/** One shared clock so every block on a screen breathes in step (one wave, not a flicker). */
function usePulse() {
  const reduce = useReduceMotion();
  const p = useSharedValue(0.55);
  useEffect(() => {
    if (reduce) return;
    p.value = withRepeat(withTiming(1, { duration: motion.slow * 3, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [p, reduce]);
  return useAnimatedStyle(() => ({ opacity: p.value }));
}

/**
 * One placeholder block. Shapes match what replaces them: `circle` for icon discs, `rounded-tile`
 * for tiles, text lines at the text's height.
 */
export function SkeletonBlock({ width = '100%', height = 16, rounded = 'rounded-md', circle }: { width?: DimensionValue; height?: number; rounded?: string; circle?: boolean }) {
  const pulse = usePulse();
  return <Animated.View className={`bg-surface-sunken ${circle ? 'rounded-chip' : rounded}`} style={[{ width: circle ? height : width, height, borderCurve: 'continuous' }, pulse]} />;
}

/** Wraps a screen-shaped skeleton: announced once as "Loading", children are hidden from readers. */
export function SkeletonScreen({ children, testID }: { children: ReactNode; testID?: string }) {
  const { t } = useT();
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={t('ui.loading')} className="gap-4">
      {children}
    </View>
  );
}

/** Card-shaped loading placeholder. */
export function Skeleton({ lines = 3, testID }: { lines?: number; testID?: string }) {
  const { t } = useT();
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={t('ui.loading')} className="gap-3 rounded-card bg-surface p-4">
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <SkeletonBlock width="60%" height={22} />
        </View>
        <SkeletonBlock width={56} height={56} rounded="rounded-pill" />
      </View>
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonBlock key={i} width={i === lines - 1 ? '70%' : '100%'} />
      ))}
    </View>
  );
}
