import i18n from 'i18next';
import type { Suggestion } from '@anvaddya/shared';
import { suggestionText } from '../text';
import { en } from '@/i18n/en';
import { hi } from '@/i18n/hi';

const make = (lang: 'en' | 'hi') => {
  const inst = i18n.createInstance();
  void inst.init({ lng: lang, resources: { en: { translation: en }, hi: { translation: hi } }, interpolation: { escapeValue: false }, initAsync: false });
  return (k: string, o?: Record<string, string | number>): string => inst.t(k, o ?? {});
};
const names = { crop: (id: string) => ({ wheat: 'Wheat', mustard: 'Mustard' })[id] ?? id, scheme: (id: string) => (id === 'pmfby' ? 'PMFBY' : id) };
const s = (kind: Suggestion['kind'], params: Suggestion['params']): Suggestion => ({
  id: kind, kind, priority: 50, titleKey: `suggest.${kind}.title`, bodyKey: `suggest.${kind}.body`, params, action: { route: '/x', label: `suggest.${kind}.action` }, expiresOn: '2026-12-20',
});

it('turns ids into words and fills the templates (en)', () => {
  const t = make('en');
  expect(suggestionText(t, s('hold', { crop: 'mustard', month: '2027-04', gain: 1350 }), names)).toEqual({
    title: 'Store your Mustard if you can',
    body: 'Store Mustard till April if you can: likely ₹1,350/qtl more.',
    action: 'See prices',
  });
  expect(suggestionText(t, s('insurance_deadline', { scheme: 'pmfby', date: '2026-12-31' }), names).body).toBe('PMFBY enrolment closes on 31 December.');
});

it('Hindi words for tasks, days and threats', () => {
  const t = make('hi');
  expect(suggestionText(t, s('task_due', { crop: 'wheat', task: 'irrigate', when: 'today' }), { ...names, crop: () => 'गेहूँ' }).title).toBe('गेहूँ में आज सिंचाई');
  expect(suggestionText(t, s('weather_prep', { threat: 'frost', from: '2026-12-16', to: '2026-12-17' }), names).title).toBe('तैयार रहें: पाला');
});

it('every kind has a title, body and action in en and hi', () => {
  for (const lang of [en, hi] as const) {
    const sg = (lang as unknown as { suggest: Record<string, { title?: string; body?: string; action?: string }> }).suggest;
    for (const kind of ['price_rising', 'hold', 'sell_now', 'task_due', 'weather_prep', 'irrigate', 'next_crop', 'scheme', 'insurance_deadline', 'complete_profile', 'add_crop']) {
      expect(sg[kind]?.title && sg[kind]?.body && sg[kind]?.action).toBeTruthy();
    }
  }
});
