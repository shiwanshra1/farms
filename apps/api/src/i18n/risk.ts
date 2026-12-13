import type { I18nText, Threat } from '@anvaddya/shared';

/** Risk alert titles and the push line (B8). Staff can edit the draft in the console before approving. */
export const THREAT_TITLE: Record<Threat, I18nText> = {
  heavy_rain: { en: 'Heavy rain expected', hi: 'भारी बारिश की संभावना' },
  flood: { en: 'Flood risk', hi: 'बाढ़ का खतरा' },
  hail: { en: 'Thunderstorm or hail expected', hi: 'आँधी-तूफ़ान या ओले की संभावना' },
  cyclone: { en: 'Cyclone warning', hi: 'चक्रवात की चेतावनी' },
  frost: { en: 'Frost or cold night expected', hi: 'पाला या ठंडी रात की संभावना' },
  heatwave: { en: 'Heatwave expected', hi: 'लू की संभावना' },
  dry_spell: { en: 'No rain for many days', hi: 'कई दिन बारिश नहीं' },
  high_wind: { en: 'Strong wind expected', hi: 'तेज़ हवा की संभावना' },
  pest: { en: 'Pest risk', hi: 'कीट का खतरा' },
};

/** "<title>: <from> to <to>" in the farmer's language; dates stay ISO for now (A11 formats them). */
export const WHEN: I18nText = { en: '{{from}} to {{to}}', hi: '{{from}} से {{to}}' };
export const OPEN_APP: I18nText = { en: 'Open the app to see what to do.', hi: 'क्या करें, यह ऐप में देखें।' };

export const pick = (t: I18nText, lang: string): string => (t as Record<string, string>)[lang] ?? t.hi ?? t.en;
export const fillText = (s: string, v: Record<string, string>): string => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => v[k] ?? '');
