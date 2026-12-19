import i18next, { type i18n as I18n } from 'i18next';
import { LANGUAGES, type LanguageCode } from '@anvaddya/shared';
import { en, type Messages } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { pa } from './locales/pa';
import { gu } from './locales/gu';
import { te } from './locales/te';
import { kn } from './locales/kn';
import { ml } from './locales/ml';
import { as_ } from './locales/as';

export { en, hi, mr, pa, gu, te, kn, ml, as_, type Messages };

/**
 * Packs shipped in the bundle. Marathi (A37a), Punjabi and Gujarati (A37b), Telugu, Kannada, Malayalam
 * and Assamese (A37c) are drafts awaiting a native speaker's check. Bengali has no pack yet.
 */
export const resources: Partial<Record<LanguageCode, { translation: Messages }>> = {
  en: { translation: en },
  hi: { translation: hi },
  mr: { translation: mr },
  pa: { translation: pa },
  gu: { translation: gu },
  te: { translation: te },
  kn: { translation: kn },
  ml: { translation: ml },
  as: { translation: as_ },
};

export const supportedLanguages = LANGUAGES;

/** South Indian languages fall back to English first (more farmers there read English than Hindi). */
const ENGLISH_FIRST: readonly LanguageCode[] = ['te', 'kn', 'ml'];

export function fallbackChain(lang: LanguageCode): LanguageCode[] {
  if (lang === 'en') return ['en'];
  if (lang === 'hi') return ['hi', 'en'];
  return ENGLISH_FIRST.includes(lang) ? [lang, 'en', 'hi'] : [lang, 'hi', 'en'];
}

/** Creates an isolated i18next instance (the app adds react-i18next on top). */
export async function createI18n(lang: LanguageCode, plugins: Parameters<I18n['use']>[0][] = []): Promise<I18n> {
  const instance = i18next.createInstance();
  for (const p of plugins) instance.use(p);
  await instance.init({
    lng: lang,
    fallbackLng: (code) => fallbackChain(code as LanguageCode),
    resources,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return instance;
}
