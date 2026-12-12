'use client';

import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { consoleEn } from './en';
import { consoleHi } from './hi';

export const CONSOLE_NS = 'console';
export type ConsoleLang = 'en' | 'hi';

let instance: I18nInstance | null = null;

export function getConsoleI18n(): I18nInstance {
  if (instance) return instance;
  const next = i18next.createInstance();
  next.use(initReactI18next);
  void next.init({
    lng: 'en',
    fallbackLng: 'en',
    defaultNS: CONSOLE_NS,
    ns: [CONSOLE_NS],
    resources: {
      en: { [CONSOLE_NS]: consoleEn },
      hi: { [CONSOLE_NS]: consoleHi },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  instance = next;
  return next;
}
