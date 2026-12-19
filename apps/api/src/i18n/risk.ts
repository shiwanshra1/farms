import type { I18nText, Threat } from '@anvaddya/shared';

/** Risk alert titles and the push line (B8). Staff can edit the draft in the console before approving. */
export const THREAT_TITLE: Record<Threat, I18nText> = {
  heavy_rain: { en: 'Heavy rain expected', hi: 'भारी बारिश की संभावना', mr: 'मुसळधार पावसाची शक्यता', pa: 'ਭਾਰੀ ਮੀਂਹ ਦੀ ਸੰਭਾਵਨਾ', gu: 'ભારે વરસાદની શક્યતા' },
  flood: { en: 'Flood risk', hi: 'बाढ़ का खतरा', mr: 'पुराचा धोका', pa: 'ਹੜ੍ਹ ਦਾ ਖ਼ਤਰਾ', gu: 'પૂરનું જોખમ' },
  hail: { en: 'Thunderstorm or hail expected', hi: 'आँधी-तूफ़ान या ओले की संभावना', mr: 'वादळ किंवा गारपिटीची शक्यता', pa: 'ਹਨੇਰੀ ਜਾਂ ਗੜਿਆਂ ਦੀ ਸੰਭਾਵਨਾ', gu: 'વાવાઝોડું કે કરાની શક્યતા' },
  cyclone: { en: 'Cyclone warning', hi: 'चक्रवात की चेतावनी', mr: 'चक्रीवादळाचा इशारा', pa: 'ਚੱਕਰਵਾਤ ਦੀ ਚੇਤਾਵਨੀ', gu: 'ચક્રવાતની ચેતવણી' },
  frost: { en: 'Frost or cold night expected', hi: 'पाला या ठंडी रात की संभावना', mr: 'हिम किंवा थंड रात्रीची शक्यता', pa: 'ਕੋਰਾ ਜਾਂ ਠੰਢੀ ਰਾਤ ਦੀ ਸੰਭਾਵਨਾ', gu: 'હિમ કે ઠંડી રાતની શક્યતા' },
  heatwave: { en: 'Heatwave expected', hi: 'लू की संभावना', mr: 'उष्णतेच्या लाटेची शक्यता', pa: 'ਲੂ ਦੀ ਸੰਭਾਵਨਾ', gu: 'લૂની શક્યતા' },
  dry_spell: { en: 'No rain for many days', hi: 'कई दिन बारिश नहीं', mr: 'अनेक दिवस पाऊस नाही', pa: 'ਕਈ ਦਿਨ ਮੀਂਹ ਨਹੀਂ', gu: 'ઘણા દિવસ વરસાદ નહીં' },
  high_wind: { en: 'Strong wind expected', hi: 'तेज़ हवा की संभावना', mr: 'जोरदार वाऱ्याची शक्यता', pa: 'ਤੇਜ਼ ਹਵਾ ਦੀ ਸੰਭਾਵਨਾ', gu: 'તેજ પવનની શક્યતા' },
  pest: { en: 'Pest risk', hi: 'कीट का खतरा', mr: 'किडीचा धोका', pa: 'ਕੀੜੇ ਦਾ ਖ਼ਤਰਾ', gu: 'જીવાતનું જોખમ' },
};

/** "<title>: <from> to <to>" in the farmer's language; dates stay ISO for now (A11 formats them). */
// mr: A37a draft; pa, gu: A37b drafts. PLACEHOLDER — native speakers to verify.
export const WHEN: I18nText = { en: '{{from}} to {{to}}', hi: '{{from}} से {{to}}', mr: '{{from}} ते {{to}}', pa: '{{from}} ਤੋਂ {{to}}', gu: '{{from}} થી {{to}}' };
export const OPEN_APP: I18nText = { en: 'Open the app to see what to do.', hi: 'क्या करें, यह ऐप में देखें।', mr: 'काय करावे ते अॅपमध्ये पाहा.', pa: 'ਕੀ ਕਰਨਾ ਹੈ, ਐਪ ਵਿੱਚ ਵੇਖੋ।', gu: 'શું કરવું, તે એપમાં જુઓ.' };

export const pick = (t: I18nText, lang: string): string => (t as Record<string, string>)[lang] ?? t.hi ?? t.en;
export const fillText = (s: string, v: Record<string, string>): string => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => v[k] ?? '');
