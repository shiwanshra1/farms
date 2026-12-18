import { en as commonEn, mr as commonMr } from '@anvaddya/i18n';
import { en, mr, t } from '../index';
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

describe('A37a Marathi pack', () => {
  it.each([
    ['app', en as unknown as Tree, mr as unknown as Tree],
    ['common', commonEn as unknown as Tree, commonMr as unknown as Tree],
  ])('%s: every key exists and keeps the same {{placeholders}} as English', (_name, base, pack) => {
    const b = flat(base);
    const m = flat(pack);
    expect([...m.keys()].sort()).toEqual([...b.keys()].sort());
    const gaps = [...b].filter(([k, v]) => vars(v).join() !== vars(m.get(k)!).join()).map(([k]) => k);
    expect(gaps).toEqual([]);
    // Written in Devanagari, not left in English (a few brand and code strings may stay Latin).
    const words = (v: string) => v.replace(/\{\{\w+\}\}/g, '').replace(/[^A-Za-z]/g, '');
    const latinOnly = [...m].filter(([, v]) => words(v).length > 8 && !/[\u0900-\u097F]/.test(v)).map(([k]) => k);
    expect(latinOnly).toEqual(_name === 'app' ? ['price.shareSign'] : []);
  });

  it('the app speaks Marathi when the farmer picks it, and the shared namespace too', () => {
    expect(t('mapSearch.label', {}, 'mr')).toBe('नकाशावर ठिकाण शोधा');
    expect(t('common.retry', {}, 'mr')).toBe('पुन्हा प्रयत्न करा');
    expect(t('land.points', { count: 3 }, 'mr')).toBe('3 कोपरे');
  });

  it('voice: Marathi where the phone has it, else Hindi (same script), else as asked', () => {
    resetVoices(['mr', 'hi', 'en']);
    expect(speechLanguage('mr')).toBe('mr-IN');
    resetVoices(['hi', 'en']);
    expect(speechLanguage('mr')).toBe('hi-IN');
    expect(speechLanguage('en')).toBe('en-IN');
    resetVoices(null);
    expect(speechLanguage('mr')).toBe('mr-IN');
  });
});
