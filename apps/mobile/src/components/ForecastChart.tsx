import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { color, pastel } from '@/theme';
import { pathOf, scalePoints } from './charts';

export interface ForecastChartProps {
  /** Past prices, oldest first. */
  history: number[];
  /** Forecast, after the last history point. */
  forecast: { mid: number; p10: number; p90: number }[];
  /** Index into `forecast` of the best period, labelled on the chart. */
  bestIndex?: number;
  bestLabel?: string;
  /** Floor line, e.g. MSP. */
  floor?: { value: number; label: string };
  /** One sentence a screen reader says instead of the drawing. */
  summary: string;
  width?: number;
  height?: number;
  testID?: string;
}

/**
 * History line + forecast band (P10–P90) + mid line (dashed) (UX 1.1 §5.5). The band and dashes mark
 * the estimate, so it never depends on colour alone.
 */
export function ForecastChart({ history, forecast, bestIndex, bestLabel, floor, summary, width = 320, height = 180, testID }: ForecastChartProps) {
  const all = [...history, ...forecast.flatMap((f) => [f.p10, f.p90]), ...(floor ? [floor.value] : [])];
  if (all.length < 2) return null;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const n = history.length + forecast.length;
  const box = { width, height, pad: 16 };
  const xs = scalePoints(Array.from({ length: n }, () => 0), box).map((p) => p.x);
  const y = (v: number) => scalePoints([v], box, min, max)[0]!.y;
  const hist = history.map((v, i) => ({ x: xs[i]!, y: y(v) }));
  const off = history.length;
  const mid = forecast.map((f, i) => ({ x: xs[off + i]!, y: y(f.mid) }));
  const top = forecast.map((f, i) => ({ x: xs[off + i]!, y: y(f.p90) }));
  const bottom = forecast.map((f, i) => ({ x: xs[off + i]!, y: y(f.p10) })).reverse();
  const join = hist.length ? [hist[hist.length - 1]!] : [];
  const band = top.length ? `${pathOf([...join, ...top, ...bottom, ...join])} Z` : '';
  const best = bestIndex !== undefined ? mid[bestIndex] : undefined;
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={summary}>
      <Svg width={width} height={height}>
        {floor ? <Line x1={box.pad} x2={width - box.pad} y1={y(floor.value)} y2={y(floor.value)} stroke={color.inkSubtle} strokeDasharray="2 4" /> : null}
        {floor ? (
          <SvgText x={box.pad} y={y(floor.value) - 4} fontSize={10} fill={color.inkMuted}>
            {floor.label}
          </SvgText>
        ) : null}
        {band ? <Path d={band} fill={pastel.rain} stroke="none" /> : null}
        {hist.length > 1 ? <Path d={pathOf(hist)} stroke={color.primary} strokeWidth={2.5} fill="none" /> : null}
        {mid.length ? <Path d={pathOf([...join, ...mid])} stroke={color.primary} strokeWidth={2} strokeDasharray="6 4" fill="none" /> : null}
        {best ? <Circle cx={best.x} cy={best.y} r={5} fill={color.success} /> : null}
        {best && bestLabel ? (
          <SvgText x={Math.min(best.x, width - 60)} y={Math.max(12, best.y - 10)} fontSize={11} fontWeight="bold" fill={color.success}>
            {bestLabel}
          </SvgText>
        ) : null}
      </Svg>
    </View>
  );
}
