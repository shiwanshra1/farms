/**
 * U6: a small Hindi (Devanagari) → Latin table so "बलिया" can match "Ballia" (UX 1.1 §6.4).
 * Rough on purpose: the result goes through `normalisePlaceName` and a 2-edit tolerance.
 */
const CONS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', ळ: 'l', क़: 'q', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f',
};
const VOWELS: Record<string, string> = { अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au' };
const SIGNS: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au' };
const VIRAMA = '्';
const NASAL = new Set(['ं', 'ँ']);
const NUKTA = '़';

export const hasDevanagari = (s: string) => /[ऀ-ॿ]/.test(s);

export function toLatin(s: string): string {
  const chars = [...s.normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    let c = chars[i]!;
    if (chars[i + 1] === NUKTA) {
      c += NUKTA;
      i++;
    }
    const base = CONS[c] ?? CONS[c.normalize('NFC')];
    if (base !== undefined) {
      out += base;
      const next = chars[i + 1];
      if (next === VIRAMA) i++;
      else if (next && SIGNS[next] !== undefined) {
        out += SIGNS[next];
        i++;
      } else if (next && (CONS[next] !== undefined || NASAL.has(next) || VOWELS[next] !== undefined)) out += 'a';
      else if (next === undefined || /\s/.test(next)) out += i + 1 < chars.length || chars.length <= 2 ? 'a' : '';
      continue;
    }
    if (VOWELS[c] !== undefined) out += VOWELS[c];
    else if (NASAL.has(c)) out += 'n';
    else if (SIGNS[c] !== undefined) out += SIGNS[c];
    else out += c;
  }
  return out;
}
