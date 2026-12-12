import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { t as translate } from './index';

export type AppLanguage = 'en' | 'hi';

interface I18n {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18n | null>(null);

/** Current language for the UI. A3 replaces the lookup with i18next and keeps this hook's shape. */
export function I18nProvider({ children, initial = 'hi' }: { children: ReactNode; initial?: AppLanguage }) {
  const [lang, setLang] = useState<AppLanguage>(initial);
  const value = useMemo<I18n>(
    () => ({ lang, setLang, t: (key, vars) => translate(key, vars, lang) }),
    [lang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useT() must be inside <I18nProvider>');
  return ctx;
}

/** BCP-47 tag for text-to-speech. */
export const speechLanguage = (lang: AppLanguage): string => (lang === 'hi' ? 'hi-IN' : 'en-IN');
