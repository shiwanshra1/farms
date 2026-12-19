import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { fallbackChain } from '@anvaddya/i18n';
import { LANGUAGES, languageCode, type LanguageCode } from '@anvaddya/shared';
import { i18n, t as translate } from './index';

/** Any launch language (PRD F01). Packs for languages other than hi/en fall back to Hindi. */
export type AppLanguage = LanguageCode;

/** Saved on the device before login (PRD F01); not personal data. */
export const LANGUAGE_KEY = 'anvaddya.language';

interface I18n {
  /** Current UI language (Hindi until the farmer picks one). */
  lang: AppLanguage;
  /** True once the farmer has picked a language on this device. */
  chosen: boolean;
  /** False until the saved choice has been read from storage. */
  ready: boolean;
  setLang: (lang: AppLanguage) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: AppLanguage }) {
  const [lang, setLangState] = useState<AppLanguage>(initial ?? 'hi');
  const [chosen, setChosen] = useState(!!initial);
  const [ready, setReady] = useState(!!initial);

  useEffect(() => {
    if (initial) return;
    let live = true;
    AsyncStorage.getItem(LANGUAGE_KEY)
      .then((saved) => {
        const parsed = languageCode.safeParse(saved);
        if (live && parsed.success) {
          setLangState(parsed.data);
          setChosen(true);
        }
      })
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [initial]);

  useEffect(() => {
    void i18n.changeLanguage(lang);
    // A37a: learn which voices this phone has before the first speaker tap.
    void loadVoices();
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    setChosen(true);
    void AsyncStorage.setItem(LANGUAGE_KEY, next);
  }, []);

  const value = useMemo<I18n>(
    () => ({ lang, chosen, ready, setLang, t: (key, vars) => translate(key, vars, lang) }),
    [lang, chosen, ready, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useT() must be inside <I18nProvider>');
  return ctx;
}

/** Base language codes the phone has a text-to-speech voice for; null until known. */
let voiceLangs: Set<string> | null = null;

/** Reads the phone's voices once (expo-speech). An empty or failed list leaves the request as is. */
export async function loadVoices(): Promise<void> {
  if (voiceLangs) return;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    if (voices.length) voiceLangs = new Set(voices.map((v) => v.language.toLowerCase().split(/[-_]/)[0]!));
  } catch {
    // No voice list on this phone: speak in the asked language and let the engine decide.
  }
}

/** For tests: forget the voice list. */
export function resetVoices(list: string[] | null = null): void {
  voiceLangs = list ? new Set(list) : null;
}

/**
 * BCP-47 tag for text-to-speech, e.g. hi-IN. A37a: when the phone has no voice for the language
 * (Marathi often needs a download), use the next in the fallback chain it does have (mr → hi →
 * en): Hindi reads the same script, where a missing voice would read nothing or spell it out.
 * A37b: only along the same script — a Hindi voice cannot read Gurmukhi or Gujarati, so Punjabi
 * and Gujarati stay as asked (Android offers to download the voice).
 */
const scriptOf = (c: LanguageCode) => LANGUAGES.find((l) => l.code === c)?.script;
export const speechLanguage = (lang: AppLanguage): string => {
  const sameScript = fallbackChain(lang).filter((c) => scriptOf(c) === scriptOf(lang));
  const use = voiceLangs ? (sameScript.find((c) => voiceLangs!.has(c)) ?? lang) : lang;
  return `${use}-IN`;
};
