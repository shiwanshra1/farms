import i18next, { type i18n as I18n } from 'i18next';
import { LANGUAGES, type LanguageCode } from '@anvaddya/shared';
import { en, type Messages } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { pa } from './locales/pa';
import { gu } from './locales/gu';

export { en, hi, mr, pa, gu, type Messages };

/**
 * Packs shipped in the bundle. Marathi (A37a), Punjabi and Gujarati (A37b) are drafts awaiting a
 * native speaker's check. Languages without a pack yet (bn, as, te, kn, ml) fall back to Hindi, then English.
 */
export const resources: Partial<Record<LanguageCode, { translation: Messages }>> = {
  en: { translation: en },
  hi: { translation: hi },
  mr: { translation: mr },
  pa: { translation: pa },
  gu: { translation: gu },
};

export const supportedLanguages = LANGUAGES;

export function fallbackChain(lang: LanguageCode): LanguageCode[] {
  return lang === 'en' ? ['en'] : lang === 'hi' ? ['hi', 'en'] : [lang, 'hi', 'en'];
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
