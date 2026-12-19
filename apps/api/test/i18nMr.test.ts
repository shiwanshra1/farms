import { describe, expect, it } from 'vitest';
import { pushText } from '../src/i18n/push';
import { suggestText, SUGGEST_TEXT } from '../src/i18n/suggest';
import { OPEN_APP, pick, THREAT_TITLE } from '../src/i18n/risk';
import { WA_TEXT } from '../src/i18n/whatsapp';

describe('A37a Marathi texts sent by the Worker', () => {
  it('push, suggestions, risk alerts and WhatsApp replies have Marathi with the same placeholders', () => {
    expect(pushText('mr').planReadyTitle).toBe('तुमची पीक योजना तयार आहे');
    expect(suggestText('mr', 'suggest.sell_now.body', { crop: 'कांदा', price: 2400 })).toBe('आज कांदा चा भाव जास्त आहे, ₹2400/क्विंटल. भाव लवकरच घसरू शकतात.');
    const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join();
    for (const [kind, p] of Object.entries(SUGGEST_TEXT.en!)) {
      for (const part of ['title', 'body', 'action'] as const) expect(vars(SUGGEST_TEXT.mr![kind as 'hold'][part])).toBe(vars(p[part]));
    }
    for (const t of Object.values(THREAT_TITLE)) expect(pick(t, 'mr')).toMatch(/[\u0900-\u097F]/);
    expect(pick(OPEN_APP, 'mr')).toBe('काय करावे ते अॅपमध्ये पाहा.');
    for (const t of Object.values(WA_TEXT)) expect((t as Record<string, string>).mr).toMatch(/[\u0900-\u097F]/);
  });
});

describe.each([
  ['pa', /[਀-੿]/],
  ['gu', /[઀-૿]/],
] as const)('A37b %s texts sent by the Worker', (lang, script) => {
  it('push, suggestions, risk alerts and WhatsApp replies are in its own script with the same placeholders', () => {
    expect(pushText(lang).planReadyTitle).toMatch(script);
    expect(suggestText(lang, 'suggest.sell_now.body', { crop: 'x', price: 2400 })).toMatch(/₹2400/);
    const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join();
    for (const [kind, p] of Object.entries(SUGGEST_TEXT.en!)) {
      for (const part of ['title', 'body', 'action'] as const) {
        const tx = SUGGEST_TEXT[lang]![kind as 'hold'][part];
        expect(vars(tx)).toBe(vars(p[part]));
        expect(tx).toMatch(script);
      }
    }
    for (const t of Object.values(THREAT_TITLE)) expect(pick(t, lang)).toMatch(script);
    expect(pick(OPEN_APP, lang)).toMatch(script);
    for (const t of Object.values(WA_TEXT)) expect((t as Record<string, string>)[lang]).toMatch(script);
  });
});

describe('A37c Telugu, Kannada, Malayalam, Assamese (Worker texts)', () => {
  it('risk titles, dates and the push line in each script; others fall back English-first for te/kn/ml', async () => {
    const { THREAT_TITLE, WHEN, OPEN_APP, pick } = await import('../src/i18n/risk');
    const { pushText } = await import('../src/i18n/push');
    const scripts: Record<string, RegExp> = { te: /[ఀ-౿]/, kn: /[ಀ-೿]/, ml: /[ഀ-ൿ]/, as: /[ঀ-৿]/ };
    for (const [l, re] of Object.entries(scripts)) {
      for (const t of Object.values(THREAT_TITLE)) expect(pick(t, l)).toMatch(re);
      expect(pick(WHEN, l)).toContain('{{from}}');
      expect(pick(OPEN_APP, l)).toMatch(re);
      expect(pushText(l as 'te').planReadyTitle).toMatch(re);
    }
    // A text with no Telugu falls back to English; with no Assamese, to Hindi.
    expect(pick({ en: 'Hello', hi: 'नमस्ते' }, 'te')).toBe('Hello');
    expect(pick({ en: 'Hello', hi: 'नमस्ते' }, 'as')).toBe('नमस्ते');
  });
});
