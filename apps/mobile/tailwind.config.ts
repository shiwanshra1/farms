import type { Config } from 'tailwindcss';
import tokens from '@anvaddya/tokens/tailwind-preset';

// nativewind/preset ships no ES module types, so it is loaded with require.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativewindPreset = require('nativewind/preset') as Partial<Config>;

/** Design tokens come only from packages/tokens (AGENTS.md). */
export default {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [nativewindPreset, tokens],
} satisfies Config;
