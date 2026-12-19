import { en as commonEn, gu as commonGu, pa as commonPa } from '@anvaddya/i18n';
import { en, gu, hi, pa, t } from '../index';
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
/** First-run and daily screens every A37b pack covers in full; the rest falls back to Hindi. */
const CORE = ['start', 'suggest', 'alerts', 'home', 'fieldWeather', 'today', 'alertDetail', 'weather', 'months', 'voiceNav', 'nav', 'ui'];

describe.each([
  ['pa', pa, commonPa, /[਀-੿]/],
  ['gu', gu, commonGu, /[઀-૿]/],
])('A37b %s pack', (code, app, common, script) => {
  it('common: every key, same {{placeholders}}, written in its own script', () => {
    const b = flat(commonEn as unknown as Tree);
    const m = flat(common as unknown as Tree);
    expect([...m.keys()].sort()).toEqual([...b.keys()].sort());
    expect([...b].filter(([k, v]) => vars(v).join() !== vars(m.get(k)!).join())).toEqual([]);
    expect([...m].filter(([, v]) => !script.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('app: core screens in full, no keys English lacks, same {{placeholders}}', () => {
    const b = flat(en as unknown as Tree);
    const m = flat(app as unknown as Tree);
    expect([...m.keys()].filter((k) => !b.has(k))).toEqual([]);
    const missing = [...b.keys()].filter((k) => CORE.includes(k.split('.')[0]!) && !m.has(k));
    expect(missing).toEqual([]);
    expect([...m].filter(([k, v]) => vars(v).join() !== vars(b.get(k)!).join()).map(([k]) => k)).toEqual([]);
    const words = (v: string) => v.replace(/\{\{\w+\}\}/g, '').replace(/[^A-Za-z]/g, '');
    expect([...m].filter(([, v]) => words(v).length > 8 && !script.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('a screen the pack leaves out falls back to Hindi', () => {
    expect(t('nav.language', {}, code as 'pa' | 'gu')).toBe((app as { nav: { language: string } }).nav.language);
    expect(t('policies.title', {}, code as 'pa' | 'gu')).toBe(hi.policies.title);
  });

  it('voice: its own voice or as asked; never a Hindi voice for another script', () => {
    resetVoices([code, 'hi', 'en']);
    expect(speechLanguage(code as 'pa' | 'gu')).toBe(`${code}-IN`);
    resetVoices(['hi', 'en']);
    expect(speechLanguage(code as 'pa' | 'gu')).toBe(`${code}-IN`);
    resetVoices(null);
  });
});
