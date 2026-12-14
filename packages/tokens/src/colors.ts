/**
 * Anvaddya Farms palette. Warm colours from the field:
 * leaf green leads, cream is the canvas, soil brown carries secondary text,
 * turmeric marks things to do, sky blue is weather. Red is reserved for real danger.
 */
export const palette = {
  leaf: {
    50: '#F1F7EE',
    100: '#DDEDD5',
    200: '#BCDAAE',
    300: '#93C27F',
    400: '#6BA757',
    500: '#4C8C3A',
    600: '#3B712D',
    700: '#2F5A25',
    800: '#274820',
    900: '#1F3A1B',
    950: '#0F2010',
  },
  cream: {
    50: '#FFFDF8',
    100: '#FBF7EE',
    200: '#F5EEDF',
    300: '#EBE0C8',
    400: '#DDCCA8',
  },
  soil: {
    100: '#EFE7DE',
    200: '#DCCDBE',
    300: '#C9B29A',
    400: '#A88B6E',
    500: '#8A6D52',
    600: '#6E5641',
    700: '#574433',
    800: '#3F3226',
    900: '#2A211A',
  },
  turmeric: {
    50: '#FFF8E1',
    100: '#FFEDB3',
    200: '#FFE083',
    300: '#FCD35A',
    400: '#F5BE2A',
    500: '#E3A615',
    600: '#C08A0C',
    700: '#946A0B',
  },
  sky: {
    50: '#EEF6FC',
    100: '#D6EAF8',
    200: '#B3D8F2',
    300: '#8CC3EA',
    400: '#5EA8DE',
    500: '#3B8FD0',
    600: '#2B74AE',
    700: '#235D8B',
    800: '#1C4A6E',
    900: '#14354F',
  },
  danger: {
    50: '#FDEEEC',
    100: '#FAD5D0',
    500: '#D33A2C',
    600: '#B32D21',
    700: '#8E2419',
  },
  white: '#FFFFFF',
  black: '#000000',
} as const;

/**
 * UX 1.1 §3.2 pastel palette (C9). Text colours are darkened where the spec's swatch is under 4.5:1:
 * blue #1E88E5 on white is 3.7:1, so buttons and links use #1565C0; leaf #2E9E62 is 3.4:1, so "good"
 * text uses #1A6B43; danger #D64545 is 4.4:1, so danger uses #B42F2F; muted #64748B is 4.49:1 on the
 * mint background, so muted text uses #56657A. The bright swatches stay for icons and art.
 * `palette` above stays for the console's older utility classes.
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
  /** Strong amber for warning marks on maps and charts (text-safe on white: 5.2:1). */
  amber: '#C2410C',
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

/** Semantic roles. Components use these, never raw palette steps. */
export const color = {
  background: pastel.bg,
  surface: pastel.card,
  surfaceMuted: pastel.bgAlt,
  surfaceSunken: pastel.blueSoft,
  border: pastel.border,
  borderStrong: pastel.border,

  ink: pastel.ink,
  inkMuted: pastel.inkMuted,
  /** Placeholders, icons and disabled labels only (not for body copy). */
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

  /** Warning marks (map pins, chart series); pale `todo` stays for backgrounds. */
  warning: pastel.amber,

  /** 1.1 extras. */
  accent: pastel.blue,
  growth: pastel.leaf,
  borderGreen: pastel.borderGreen,
} as const;

/** Text-on-background pairs that must stay ≥ 4.5:1 (checked in the token tests). */
export const textPairs: [fg: keyof typeof color, bg: keyof typeof color][] = [
  ['ink', 'background'], ['ink', 'surface'], ['ink', 'surfaceMuted'], ['ink', 'surfaceSunken'],
  ['inkMuted', 'background'], ['inkMuted', 'surface'], ['inkMuted', 'surfaceMuted'],
  ['onPrimary', 'primary'], ['onPrimary', 'primaryPressed'], ['primary', 'surface'], ['primary', 'primarySoft'],
  ['onTodo', 'todo'], ['onTodo', 'todoSoft'], ['onWeather', 'weather'], ['weather', 'weatherSoft'],
  ['onDanger', 'danger'], ['danger', 'dangerSoft'], ['danger', 'surface'],
  ['onSuccess', 'success'], ['success', 'successSoft'], ['success', 'surface'], ['warning', 'surface'],
];

/** Ordered categorical series for console analytics charts (C02), 1.1 pastel family. */
export const consoleChart = [pastel.blueText, pastel.leafText, pastel.amber, pastel.night, '#7C3AED'] as const;

/** Sky gradients for the signature "plant under its own sky" card. */
export const sky = {
  clear: [palette.sky[300], palette.sky[100]],
  cloudy: ['#B9C4CE', '#E4E9EE'],
  rain: ['#7D8C99', '#B9C4CE'],
  storm: ['#3A4652', '#6C7884'],
  heat: [palette.turmeric[300], palette.cream[100]],
  night: [palette.sky[900], palette.sky[700]],
} as const;

export type SkyCondition = keyof typeof sky;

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
