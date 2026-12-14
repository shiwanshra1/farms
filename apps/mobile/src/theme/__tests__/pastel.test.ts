import { color, pastel } from '@/theme';

/** WCAG relative luminance and contrast ratio. */
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
};

describe('U2 pastel colours', () => {
  const surfaces = { background: color.background, surface: color.surface, surfaceMuted: color.surfaceMuted, primarySoft: color.primarySoft };
  it.each([
    ['ink', color.ink],
    ['inkMuted', color.inkMuted],
    ['primary', color.primary],
    ['success', color.success],
    ['danger', color.danger],
  ])('%s text is at least 4.5:1 on every surface', (_name, fg) => {
    for (const bg of Object.values(surfaces)) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([
    ['onPrimary/primary', color.onPrimary, color.primary],
    ['onDanger/danger', color.onDanger, color.danger],
    ['onSuccess/success', color.onSuccess, color.success],
    ['onWeather/weather', color.onWeather, color.weather],
    ['onTodo/todo', color.onTodo, color.todo],
    ['onTodo/todoSoft', color.onTodo, color.todoSoft],
    ['success/successSoft', color.success, color.successSoft],
    ['danger/dangerSoft', color.danger, color.dangerSoft],
    ['ink/lavender', color.ink, pastel.lavender],
    ['ink/rain', color.ink, pastel.rain],
    ['white/night', pastel.white, pastel.night],
  ])('%s is at least 4.5:1', (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('uses the brand background, card and text colours (15 Dec 2026)', () => {
    expect(color.background).toBe('#F2F7FC');
    expect(color.surface).toBe('#FFFFFF');
    expect(color.ink).toBe('#101828');
    expect(color.primary).toBe('#0755A6');
    expect(color.header).toBe('#06366D');
  });
});
