import { View, useWindowDimensions } from 'react-native';
import { SkeletonBlock, SkeletonScreen } from '@/components';

/**
 * Loading Home in the shape of Home: weather card (big icon + number, 4-day strip), health chip, crop
 * card, "Today's work" with two task rows, then the 4 tiles. Nothing jumps when the data lands.
 */
export function HomeSkeleton() {
  const { width } = useWindowDimensions();
  const cols = width >= 360 ? 4 : 2;
  return (
    <SkeletonScreen testID="today-skeleton">
      <View className="gap-4 rounded-card bg-surface p-4" style={{ borderCurve: 'continuous' }}>
        <SkeletonBlock width={80} height={16} />
        <View className="flex-row items-center gap-3">
          <SkeletonBlock circle height={44} />
          <View className="gap-2">
            <SkeletonBlock width={72} height={38} rounded="rounded-lg" />
            <SkeletonBlock width={140} height={14} />
          </View>
        </View>
        <View className="flex-row gap-2">
          {[0, 1, 2, 3].map((i) => (
            <View key={i} className="flex-1">
              <SkeletonBlock height={96} rounded="rounded-tile" />
            </View>
          ))}
        </View>
      </View>
      <SkeletonBlock width={190} height={44} rounded="rounded-chip" />
      <SkeletonBlock height={220} rounded="rounded-card" />
      <SkeletonBlock width={150} height={22} />
      {[0, 1].map((i) => (
        <View key={i} className="flex-row items-center gap-3 rounded-card bg-surface p-3">
          <SkeletonBlock circle height={44} />
          <View className="flex-1 gap-2">
            <SkeletonBlock width="70%" height={16} />
            <SkeletonBlock width="40%" height={12} />
          </View>
        </View>
      ))}
      <View className="flex-row flex-wrap gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <View key={i} style={{ width: `${100 / cols - 3}%` }}>
            <SkeletonBlock height={92} rounded="rounded-tile" />
          </View>
        ))}
      </View>
    </SkeletonScreen>
  );
}
