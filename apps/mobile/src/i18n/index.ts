import { en, type Messages } from './en';
import { hi } from './hi';

/**
 * Minimal lookup until A3 wires i18next (language picker, device detection).
 * Keys are dotted paths, e.g. t('dev.connected', { ms: 12 }).
 */
const packs: Record<'en' | 'hi', Messages> = { en, hi };

export function t(key: string, vars: Record<string, string | number> = {}, lang: 'en' | 'hi' = 'en'): string {
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], packs[lang]);
  const text = typeof value === 'string' ? value : key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ''));
}

export { en, hi, type Messages };
