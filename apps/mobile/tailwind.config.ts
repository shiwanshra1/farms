import type { Config } from 'tailwindcss';
import tokens from '@anvaddya/tokens/tailwind-preset';
import { color, pastel, radius11 } from '@anvaddya/tokens';

// nativewind/preset ships no ES module types, so it is loaded with require.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativewindPreset = require('nativewind/preset') as Partial<Config>;

/**
 * Design tokens come from packages/tokens (AGENTS.md): the 1.1 pastel colours and radii (C9), plus
 * the app's extra pastel names.
 */
export default {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [nativewindPreset, tokens],
  theme: {
    extend: {
      colors: {
        background: color.background,
        surface: { DEFAULT: color.surface, muted: color.surfaceMuted, sunken: color.surfaceSunken },
        border: { DEFAULT: color.border, strong: color.borderStrong, green: color.borderGreen },
        ink: { DEFAULT: color.ink, muted: color.inkMuted, subtle: color.inkSubtle, inverse: color.inkInverse },
        primary: { DEFAULT: color.primary, pressed: color.primaryPressed, soft: color.primarySoft, fg: color.onPrimary },
        todo: { DEFAULT: color.todo, soft: color.todoSoft, fg: color.onTodo },
        weather: { DEFAULT: color.weather, soft: color.weatherSoft, fg: color.onWeather },
        success: { DEFAULT: color.success, soft: color.successSoft, fg: color.onSuccess },
        danger: { DEFAULT: color.danger, soft: color.dangerSoft, fg: color.onDanger },
        accent: color.accent,
        growth: color.growth,
        mint: pastel.leafSoft,
        sun: pastel.sun,
        peach: pastel.peach,
        lavender: pastel.lavender,
        rain: pastel.rain,
        night: pastel.night,
      },
      borderRadius: {
        card: `${radius11.card}px`,
        tile: `${radius11.tile}px`,
        button: `${radius11.button}px`,
        chip: `${radius11.chip}px`,
      },
    },
  },
} satisfies Config;
