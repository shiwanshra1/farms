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

/** Semantic roles. Components use these, never raw palette steps. */
export const color = {
  background: palette.cream[100],
  surface: palette.white,
  surfaceMuted: palette.cream[50],
  surfaceSunken: palette.cream[200],
  border: palette.cream[300],
  borderStrong: palette.soil[200],

  ink: palette.soil[900],
  /** Secondary body text (WCAG AA ≥ 4.5:1 on cream[100] and white). */
  inkMuted: palette.soil[600],
  /** Placeholders, icons and disabled labels only (not for body copy). */
  inkSubtle: palette.soil[400],
  inkInverse: palette.white,

  primary: palette.leaf[600],
  primaryPressed: palette.leaf[700],
  primarySoft: palette.leaf[50],
  onPrimary: palette.white,

  todo: palette.turmeric[400],
  todoSoft: palette.turmeric[50],
  onTodo: palette.soil[900],

  weather: palette.sky[600],
  weatherSoft: palette.sky[50],
  onWeather: palette.white,

  danger: palette.danger[600],
  dangerSoft: palette.danger[50],
  onDanger: palette.white,

  success: palette.leaf[500],
  successSoft: palette.leaf[50],
  onSuccess: palette.white,
} as const;

/** Ordered categorical series for console analytics charts (C02). */
export const consoleChart = [
  palette.leaf[600],
  palette.sky[600],
  palette.turmeric[500],
  palette.soil[500],
  palette.leaf[400],
] as const;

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
