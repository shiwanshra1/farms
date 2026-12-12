import { useEffect, useRef } from 'react';
import { Animated, View, type DimensionValue } from 'react-native';
import { motion } from '@anvaddya/tokens';
import { useT } from '@/i18n/context';

/** One pulsing placeholder block. Cheap: a single native-driver opacity loop. */
export function SkeletonBlock({ width = '100%', height = 16, rounded = 'rounded-md' }: { width?: DimensionValue; height?: number; rounded?: string }) {
  const opacity = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: motion.slow * 2, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: motion.slow * 2, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View className={`bg-surface-sunken ${rounded}`} style={{ width, height, opacity }} />;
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
