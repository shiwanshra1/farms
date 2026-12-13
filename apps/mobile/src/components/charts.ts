/** Pure helpers for Sparkline and ForecastChart (unit-tested). */

export interface Box {
  width: number;
  height: number;
  pad: number;
}

/** Scales values into SVG points; a flat series sits in the middle. */
export function scalePoints(values: number[], box: Box, min = Math.min(...values), max = Math.max(...values)): { x: number; y: number }[] {
  const n = values.length;
  const span = max - min;
  const w = box.width - box.pad * 2;
  const h = box.height - box.pad * 2;
  return values.map((v, i) => ({
    x: box.pad + (n === 1 ? w / 2 : (w * i) / (n - 1)),
    y: span === 0 ? box.pad + h / 2 : box.pad + h - ((v - min) / span) * h,
  }));
}

export const pathOf = (pts: { x: number; y: number }[]): string =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
