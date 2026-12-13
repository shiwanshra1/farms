/** Pure layout for the F32 monthly chart: bar positions in a viewBox, plus the expected band. */
export interface Bar {
  month: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function chartLayout(
  series: { month: string; median: number }[],
  expected: { low: number; high: number } | null,
  width = 320,
  height = 160,
): { bars: Bar[]; band: { y: number; h: number } | null; min: number; max: number } {
  if (!series.length) return { bars: [], band: null, min: 0, max: 0 };
  const values = [...series.map((s) => s.median), ...(expected ? [expected.low, expected.high] : [])];
  const max = Math.max(...values);
  // Start the axis below the lowest price so changes show, but never below zero.
  const min = Math.max(0, Math.min(...values) * 0.9);
  const span = max - min || 1;
  const step = width / series.length;
  const w = Math.max(2, step * 0.7);
  const yOf = (v: number) => height - ((v - min) / span) * height;
  const bars = series.map((s, i) => {
    const y = yOf(s.median);
    return { month: s.month, x: i * step + (step - w) / 2, y, w, h: height - y };
  });
  const band = expected ? { y: yOf(expected.high), h: Math.max(2, yOf(expected.low) - yOf(expected.high)) } : null;
  return { bars, band, min: Math.min(...series.map((s) => s.median)), max: Math.max(...series.map((s) => s.median)) };
}
