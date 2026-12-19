import { as_ as commonAs, en as commonEn, fallbackChain, kn as commonKn, ml as commonMl, te as commonTe } from '@anvaddya/i18n';
import { as_, en, hi, kn, ml, t, te } from '../index';
import { resetVoices, speechLanguage } from '../context';

type Tree = { [k: string]: string | Tree };
function flat(o: Tree, pre = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') out.set(pre + k, v);
    else for (const [kk, vv] of flat(v, `${pre}${k}.`)) out.set(kk, vv);
  }
  return out;
}
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
/** Screens every A37c pack covers in full; the rest fall back (English first for te/kn/ml). */
const CORE = ['start', 'alerts', 'today', 'months', 'nav', 'ui'];

describe.each([
  ['te', te, commonTe, /[ఀ-౿]/, 'en'],
  ['kn', kn, commonKn, /[ಀ-೿]/, 'en'],
  ['ml', ml, commonMl, /[ഀ-ൿ]/, 'en'],
  ['as', as_, commonAs, /[ঀ-৿]/, 'hi'],
] as const)('A37c %s pack', (code, app, common, script, next) => {
  it('common: every key, same {{placeholders}}, written in its own script', () => {
    const b = flat(commonEn as unknown as Tree);
    const m = flat(common as unknown as Tree);
    expect([...m.keys()].sort()).toEqual([...b.keys()].sort());
    expect([...b].filter(([k, v]) => vars(v).join() !== vars(m.get(k)!).join())).toEqual([]);
    expect([...m].filter(([, v]) => !script.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('app: core screens in full, no unknown keys, same {{placeholders}}, own script', () => {
    const b = flat(en as unknown as Tree);
    const m = flat(app as unknown as Tree);
    expect([...m.keys()].filter((k) => !b.has(k))).toEqual([]);
    expect([...b.keys()].filter((k) => CORE.includes(k.split('.')[0]!) && !m.has(k))).toEqual([]);
    expect([...m].filter(([k, v]) => vars(v).join() !== vars(b.get(k)!).join()).map(([k]) => k)).toEqual([]);
    const words = (v: string) => v.replace(/\{\{\w+\}\}/g, '').replace(/[^A-Za-z]/g, '');
    expect([...m].filter(([, v]) => words(v).length > 8 && !script.test(v)).map(([k]) => k)).toEqual([]);
  });

  it(`a screen the pack leaves out falls back to ${next === 'en' ? 'English' : 'Hindi'}`, () => {
    expect(fallbackChain(code)[1]).toBe(next);
    expect(t('nav.language', {}, code)).toBe((app as { nav: { language: string } }).nav.language);
    expect(t('policies.title', {}, code)).toBe(next === 'en' ? en.policies.title : hi.policies.title);
  });

  it('voice: its own voice code', () => {
    resetVoices([code, 'hi', 'en']);
    expect(speechLanguage(code)).toBe(`${code}-IN`);
    resetVoices(null);
  });
});
