/**
 * Noto Sans covers every script we ship (Devanagari, Gurmukhi, Gujarati,
 * Bengali-Assamese, Latin), so every language looks equally good.
 * Sizes are in px (dp on Android). Body text is 17 to 18, per the design rules.
 */
export const fontFamily = {
  sans: ['NotoSans', 'Noto Sans', 'NotoSansDevanagari', 'system-ui', 'sans-serif'],
  sansMedium: ['NotoSans-Medium', 'Noto Sans', 'system-ui', 'sans-serif'],
  sansBold: ['NotoSans-Bold', 'Noto Sans', 'system-ui', 'sans-serif'],
  mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
} as const;

/** Web/console font stacks (CSS / Next.js font variable + Noto Sans fallback). */
export const consoleFontFamily = {
  sans: ['var(--font-noto-sans)', 'Noto Sans', 'Noto Sans Devanagari', 'system-ui', 'sans-serif'],
  mono: fontFamily.mono,
} as const;

export const fontSize = {
  caption: { size: 14, lineHeight: 20 },
  label: { size: 15, lineHeight: 20 },
  body: { size: 17, lineHeight: 26 },
  bodyLarge: { size: 18, lineHeight: 28 },
  title: { size: 22, lineHeight: 30 },
  headline: { size: 28, lineHeight: 36 },
  display: { size: 36, lineHeight: 44 },
} as const;

/** Console is denser than the app. */
export const consoleFontSize = {
  xs: { size: 12, lineHeight: 16 },
  sm: { size: 13, lineHeight: 18 },
  base: { size: 14, lineHeight: 20 },
  lg: { size: 16, lineHeight: 24 },
  xl: { size: 20, lineHeight: 28 },
  '2xl': { size: 24, lineHeight: 32 },
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;
