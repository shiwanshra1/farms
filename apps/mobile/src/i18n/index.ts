import i18next, { type TOptions } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LANGUAGES, type LanguageCode } from '@anvaddya/shared';
import { fallbackChain, resources as common } from '@anvaddya/i18n';
import { en, type Messages } from './en';
import { hi } from './hi';

/**
 * One i18next instance for the app. Two namespaces:
 * - `mobile` (this folder): app-only strings, looked up first;
 * - `translation` (packages/i18n): strings shared with the console.
 * Languages without a pack yet fall back to Hindi, then English.
 */
const app: Partial<Record<LanguageCode, Messages>> = { en, hi };

export const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
  lng: 'hi',
  fallbackLng: (code: string) => fallbackChain(code as LanguageCode),
  ns: ['mobile', 'translation'],
  defaultNS: 'mobile',
  fallbackNS: 'translation',
  resources: Object.fromEntries(
    LANGUAGES.map(({ code }) => [code, { mobile: app[code] ?? {}, translation: common[code]?.translation ?? {} }]),
  ),
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
});

/** Look up a string; `lang` overrides the current language for this one call. */
export function t(key: string, vars: TOptions = {}, lang?: LanguageCode): string {
  return i18n.t(key, lang ? { ...vars, lng: lang } : vars) as string;
}

export { en, hi, type Messages };
