'use client';

import { useTranslation } from 'react-i18next';

/** Picks the console language from a content `{ en, hi, ... }` text, falling back to English. */
export function useLocal() {
  const { i18n } = useTranslation();
  return (t: Record<string, string | undefined> | undefined) => (t ? (t[i18n.language] ?? t.en ?? Object.values(t)[0] ?? '') : '');
}
