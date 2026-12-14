import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { gradients } from '@/theme';

/** Angle in CSS degrees → SVG gradient vector (0..1 box). */
function vector(angle: number) {
  const r = ((angle - 90) * Math.PI) / 180;
  const x = Math.cos(r) / 2;
  const y = Math.sin(r) / 2;
  return { x1: 0.5 - x, y1: 0.5 - y, x2: 0.5 + x, y2: 0.5 + y };
}

/** A view on the brand hero or light gradient (drawn with react-native-svg, no extra module). */
export function Gradient({ kind = 'hero', style, className, children, radius = 0 }: { kind?: keyof typeof gradients; style?: StyleProp<ViewStyle>; className?: string; children?: ReactNode; radius?: number }) {
  const g = gradients[kind];
  const v = vector(g.angle);
  const id = `g-${kind}`;
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]} className={className}>
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} {...v}>
            {g.colors.map((c, i) => (
              <Stop key={c} offset={g.locations[i]} stopColor={c} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      {children}
    </View>
  );
}
