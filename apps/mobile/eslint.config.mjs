// The app's ESLint config: the monorepo rules plus app-only rules. ESLint 10 uses the nearest
// config to each file, so this file takes over for apps/mobile.
import root from '../../eslint.config.mjs';

const HEX = 'Literal[value=/^#[0-9A-Fa-f]{3,8}$/]';

export default [
  ...root,
  {
    // U2: colours come from src/theme (tokens), never as hex literals in app code.
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ignores: ['src/theme/**', 'src/features/crops/art/**', '**/__tests__/**'],
    rules: {
      'no-restricted-syntax': ['error', { selector: HEX, message: 'Use a colour from @/theme, not a hex literal.' }, { selector: `TemplateLiteral > TemplateElement[value.raw=/#[0-9A-Fa-f]{6}/]`, message: 'Use a colour from @/theme, not a hex literal.' }],
    },
  },
];
