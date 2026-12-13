/**
 * UX 1.1 §5.9 voice navigation: a spoken phrase (hi or en) → a screen. On the phone, no network,
 * no audio kept. Keyword lists, longest match wins; a crop name + a price word → that crop's price.
 */
export type Intent =
  | { kind: 'crop_price'; cropId: string }
  | { kind: 'route'; key: RouteKey }
  | { kind: 'none' };

export type RouteKey = 'mandi' | 'weather' | 'next_task' | 'insurance' | 'help' | 'schemes' | 'seva' | 'farm' | 'profile' | 'alerts' | 'land';

export const ROUTES: Record<RouteKey, string> = {
  mandi: '/mandi',
  weather: '/weather',
  next_task: '/today',
  insurance: '/insurance',
  help: '/message',
  schemes: '/schemes',
  seva: '/seva',
  farm: '/farm',
  profile: '/profile',
  alerts: '/inbox',
  land: '/seva',
};

const PRICE_WORDS = ['भाव', 'दाम', 'कीमत', 'रेट', 'मंडी', 'bhav', 'daam', 'price', 'rate', 'mandi'];

/** Ordered: more specific first. */
const KEYWORDS: [RouteKey, string[]][] = [
  ['next_task', ['अगला काम', 'आज का काम', 'आज क्या करना', 'क्या करना है', 'next task', 'today task', 'what to do', 'kaam']],
  ['weather', ['मौसम', 'बारिश', 'बरसात', 'पाला', 'आँधी', 'weather', 'rain', 'mausam', 'barish']],
  ['insurance', ['बीमा', 'फसल बीमा', 'फ़सल बीमा', 'insurance', 'bima', 'pmfby']],
  ['schemes', ['योजना', 'योजनाएँ', 'सरकारी योजना', 'scheme', 'yojana', 'pm kisan', 'पीएम किसान']],
  ['land', ['ज़मीन', 'जमीन', 'पट्टा', 'land', 'lease', 'zameen', 'jameen']],
  ['seva', ['सेवा', 'मज़दूर', 'मजदूर', 'ट्रैक्टर', 'ड्रोन', 'labour', 'tractor', 'drone', 'seva', 'service']],
  ['alerts', ['सूचना', 'चेतावनी', 'अलर्ट', 'alert', 'alerts', 'notification', 'warning']],
  ['farm', ['मेरा खेत', 'मेरे खेत', 'खेत', 'my farm', 'my field', 'field', 'farm', 'khet']],
  ['profile', ['प्रोफ़ाइल', 'प्रोफाइल', 'मेरी जानकारी', 'profile', 'my details', 'account']],
  ['help', ['मदद', 'सहायता', 'help', 'madad', 'support', 'call']],
  ['mandi', PRICE_WORDS],
];

/** Lower case, no punctuation, nukta-insensitive (ज़ = ज), single spaces. */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/़/g, '')
    .replace(/[.,!?।॥"'’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const has = (text: string, word: string) => {
  const w = normalise(word);
  // Latin words on word boundaries; Devanagari as substrings (no \b for Indic scripts).
  return /^[a-z0-9 ]+$/.test(w) ? new RegExp(`(^| )${w.replace(/ /g, ' ')}( |$)`).test(text) : text.includes(w);
};

export interface CropName {
  id: string;
  names: string[];
}

export function matchIntent(phrase: string, crops: CropName[]): Intent {
  const text = normalise(phrase);
  if (!text) return { kind: 'none' };
  const crop = crops
    .flatMap((c) => c.names.filter(Boolean).map((n) => ({ id: c.id, n })))
    .sort((a, b) => b.n.length - a.n.length)
    .find(({ n }) => has(text, n));
  const wantsPrice = PRICE_WORDS.some((w) => has(text, w));
  if (crop && wantsPrice) return { kind: 'crop_price', cropId: crop.id };
  for (const [key, words] of KEYWORDS) if (words.some((w) => has(text, w))) return { kind: 'route', key };
  // A crop name alone most often means its price.
  if (crop) return { kind: 'crop_price', cropId: crop.id };
  return { kind: 'none' };
}
