'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
} from 'firebase/auth';
import * as React from 'react';
import { I18nextProvider } from 'react-i18next';
import { getConsoleI18n, type ConsoleLang } from '@/i18n';
import { evaluateConsoleAccess, type ConsoleAccessState } from '@/lib/auth';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase';

interface ConsoleContextValue {
  access: ConsoleAccessState;
  firebaseConfigured: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  lang: ConsoleLang;
  setLang: (lang: ConsoleLang) => void;
  selectedZone: string;
  setSelectedZone: (zone: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}

const ConsoleContext = React.createContext<ConsoleContextValue | null>(null);

const LANG_STORAGE_KEY = 'anvaddya_console_lang';

export function ConsoleProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            retry: 1,
          },
        },
      }),
  );
  const [i18n] = React.useState(() => getConsoleI18n());
  const [lang, setLangState] = React.useState<ConsoleLang>('en');
  const [selectedZone, setSelectedZone] = React.useState<string>('all');
  const [searchQuery, setSearchQuery] = React.useState<string>('');

  const firebaseConfigured = isFirebaseConfigured();
  const [access, setAccess] = React.useState<ConsoleAccessState>(
    firebaseConfigured ? { status: 'loading' } : { status: 'unauthenticated' },
  );
  const [signingIn, setSigningIn] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'hi' || saved === 'en') {
        setLangState(saved);
        void i18n.changeLanguage(saved);
      }
    } catch {
      // Ignore storage access failures in private browsing.
    }
  }, [i18n]);

  React.useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAccess({ status: 'unauthenticated' });
      return;
    }
    return onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setAccess({ status: 'unauthenticated' });
        return;
      }
      try {
        const token = await user.getIdTokenResult();
        setAccess(
          evaluateConsoleAccess(
            { uid: user.uid, email: user.email, displayName: user.displayName },
            token.claims,
          ),
        );
      } catch {
        setAccess({ status: 'no_access', role: null, email: user.email });
      }
    });
  }, []);

  const setLang = React.useCallback(
    (nextLang: ConsoleLang) => {
      setLangState(nextLang);
      void i18n.changeLanguage(nextLang);
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
      } catch {
        // Ignore storage access failures.
      }
    },
    [i18n],
  );

  const signInWithGoogle = React.useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setAuthError(null);
    setSigningIn(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
      if (apiBase) {
        const idToken = await cred.user.getIdToken();
        const res = await fetch(`${apiBase.replace(/\/$/, '')}/v1/auth/bootstrap`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ language: lang }),
        }).catch(() => null);
        if (res && res.ok) {
          await cred.user.getIdToken(true);
        }
      }
      const refreshed = await cred.user.getIdTokenResult(true);
      setAccess(
        evaluateConsoleAccess(
          { uid: cred.user.uid, email: cred.user.email, displayName: cred.user.displayName },
          refreshed.claims,
        ),
      );
    } catch {
      setAuthError('signInError');
    } finally {
      setSigningIn(false);
    }
  }, [lang]);

  const signOut = React.useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    await fbSignOut(auth);
    setAccess({ status: 'unauthenticated' });
  }, []);

  const value = React.useMemo<ConsoleContextValue>(
    () => ({
      access,
      firebaseConfigured,
      signingIn,
      authError,
      signInWithGoogle,
      signOut,
      lang,
      setLang,
      selectedZone,
      setSelectedZone,
      searchQuery,
      setSearchQuery,
    }),
    [
      access,
      firebaseConfigured,
      signingIn,
      authError,
      signInWithGoogle,
      signOut,
      lang,
      setLang,
      selectedZone,
      searchQuery,
    ],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>
      </I18nextProvider>
    </QueryClientProvider>
  );
}

export function useConsole(): ConsoleContextValue {
  const ctx = React.useContext(ConsoleContext);
  if (!ctx) {
    throw new Error('useConsole must be used inside ConsoleProviders');
  }
  return ctx;
}
