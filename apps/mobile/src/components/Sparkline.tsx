import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color } from '@/theme';
import { pathOf, scalePoints } from './charts';

/** Small trend line. Decorative: the numbers next to it carry the meaning. */
export function Sparkline({ values, width = 96, height = 32, testID }: { values: number[]; width?: number; height?: number; testID?: string }) {
  if (values.length < 2) return null;
  const d = pathOf(scalePoints(values, { width, height, pad: 2 }));
  return (
    <View testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Path d={d} stroke={color.primary} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
    </View>
  );
}
