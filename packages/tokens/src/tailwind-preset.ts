import type { Config } from 'tailwindcss';
import { color, palette } from './colors';
import { fontFamily } from './typography';
import { cssShadow, radius, space } from './layout';

const px = (n: number) => `${n}px`;
const toPx = <T extends Record<string | number, number>>(scale: T) =>
  Object.fromEntries(Object.entries(scale).map(([k, v]) => [k, px(v)])) as Record<string, string>;

/**
 * Shared Tailwind preset. The mobile app uses it through NativeWind and the
 * console through Tailwind CSS, so both always match.
 */
const preset = {
  content: [],
  theme: {
    extend: {
      colors: {
        leaf: palette.leaf,
        cream: palette.cream,
        soil: palette.soil,
        turmeric: palette.turmeric,
        sky: palette.sky,
        danger: {
          ...palette.danger,
          DEFAULT: color.danger,
          soft: color.dangerSoft,
          fg: color.onDanger,
        },
        background: color.background,
        surface: { DEFAULT: color.surface, muted: color.surfaceMuted, sunken: color.surfaceSunken },
        border: { DEFAULT: color.border, strong: color.borderStrong },
        ink: {
          DEFAULT: color.ink,
          muted: color.inkMuted,
          subtle: color.inkSubtle,
          inverse: color.inkInverse,
        },
        primary: {
          DEFAULT: color.primary,
          pressed: color.primaryPressed,
          soft: color.primarySoft,
          fg: color.onPrimary,
        },
        todo: { DEFAULT: color.todo, soft: color.todoSoft, fg: color.onTodo },
        weather: { DEFAULT: color.weather, soft: color.weatherSoft, fg: color.onWeather },
        success: { DEFAULT: color.success, soft: color.successSoft, fg: color.onSuccess },
      },
      fontFamily: {
        sans: [...fontFamily.sans],
        medium: [...fontFamily.sansMedium],
        bold: [...fontFamily.sansBold],
        mono: [...fontFamily.mono],
      },
      fontSize: {
        caption: ['14px', '20px'],
        label: ['15px', '20px'],
        body: ['17px', '26px'],
        'body-lg': ['18px', '28px'],
        title: ['22px', '30px'],
        headline: ['28px', '36px'],
        display: ['36px', '44px'],
      },
      spacing: { ...toPx(space), tap: '56px' },
      borderRadius: {
        sm: px(radius.sm),
        md: px(radius.md),
        lg: px(radius.lg),
        card: px(radius.card),
        xl: px(radius.xl),
        pill: px(radius.pill),
      },
      minHeight: { tap: '56px' },
      minWidth: { tap: '56px' },
      boxShadow: { card: cssShadow.card, raised: cssShadow.raised },
    },
  },
} satisfies Config;

export default preset;
