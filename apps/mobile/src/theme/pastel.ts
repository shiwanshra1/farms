/**
 * UX 1.1 §3.2 pastel palette: a LOCAL STAND-IN for the console track's C9 (`packages/tokens`), per
 * decision D9. When C9 merges, this file goes and `src/theme/index.ts` re-exports the tokens.
 *
 * Text colours are darkened where the spec's swatch is under 4.5:1 (see `pastel.test.ts`):
 * blue #1E88E5 on white is 3.7:1, so buttons and links use #1565C0 (5.8:1); leaf #2E9E62 is 3.4:1, so
 * "good" text uses #1A6B43; danger #D64545 is 4.4:1, so danger uses #B42F2F; muted #64748B is 4.49:1 on
 * the mint background, so muted text uses #56657A. The bright swatches stay for icons and art.
 */
export const pastel = {
  bg: '#F3FAF6',
  bgAlt: '#F4F8FD',
  card: '#FFFFFF',
  border: '#D6E4F5',
  borderGreen: '#CFE8DA',
  blue: '#1E88E5',
  blueText: '#1565C0',
  bluePressed: '#0F4C92',
  blueSoft: '#E8F1FC',
  leaf: '#2E9E62',
  leafText: '#1A6B43',
  leafSoft: '#D5F0E0',
  sun: '#FFF3C4',
  sunGlow: '#FFE08A',
  peach: '#FFE4CC',
  lavender: '#E6E3F5',
  cloud: '#FFFFFF',
  rain: '#DCEBFA',
  rainStreak: '#9CC3EC',
  storm: '#C9C3E6',
  night: '#2B3A67',
  nightDeep: '#1D2850',
  star: '#FFF3C4',
  ink: '#0F172A',
  inkMuted: '#56657A',
  inkSubtle: '#94A3B8',
  danger: '#B42F2F',
  dangerSoft: '#FDE2E2',
  white: '#FFFFFF',
} as const;

/** Same semantic roles as `@anvaddya/tokens` `color`, mapped to the pastel palette. */
export const color = {
  background: pastel.bg,
  surface: pastel.card,
  surfaceMuted: pastel.bgAlt,
  surfaceSunken: pastel.blueSoft,
  border: pastel.border,
  borderStrong: pastel.border,

  ink: pastel.ink,
  inkMuted: pastel.inkMuted,
  inkSubtle: pastel.inkSubtle,
  inkInverse: pastel.white,

  primary: pastel.blueText,
  primaryPressed: pastel.bluePressed,
  primarySoft: pastel.blueSoft,
  onPrimary: pastel.white,

  todo: pastel.peach,
  todoSoft: pastel.sun,
  onTodo: pastel.ink,

  weather: pastel.blueText,
  weatherSoft: pastel.rain,
  onWeather: pastel.white,

  danger: pastel.danger,
  dangerSoft: pastel.dangerSoft,
  onDanger: pastel.white,

  success: pastel.leafText,
  successSoft: pastel.leafSoft,
  onSuccess: pastel.white,

  /** 1.1 extras. */
  accent: pastel.blue,
  growth: pastel.leaf,
  borderGreen: pastel.borderGreen,
} as const;

/** Sky states for SkyScene (UX 1.1 §3.4): top and bottom of the gradient. */
export const skyColors = {
  sunny: [pastel.sun, pastel.bg],
  cloudy: [pastel.lavender, pastel.bgAlt],
  rain: [pastel.rain, pastel.bgAlt],
  storm: [pastel.storm, pastel.lavender],
  night: [pastel.nightDeep, pastel.night],
} as const;

/** UX 1.1 §3.2 radius (dp). */
export const radius11 = { card: 20, tile: 14, chip: 999, button: 16 } as const;
