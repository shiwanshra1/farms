import { fallbackChain } from '@anvaddya/i18n';
import type { I18nText, LanguageCode, Threat } from '@anvaddya/shared';

/** Risk alert titles and the push line (B8). Staff can edit the draft in the console before approving. */
export const THREAT_TITLE: Record<Threat, I18nText> = {
  heavy_rain: { en: 'Heavy rain expected', hi: 'भारी बारिश की संभावना', mr: 'मुसळधार पावसाची शक्यता', pa: 'ਭਾਰੀ ਮੀਂਹ ਦੀ ਸੰਭਾਵਨਾ', gu: 'ભારે વરસાદની શક્યતા', te: 'భారీ వర్షం అవకాశం', kn: 'ಭಾರಿ ಮಳೆಯ ಸಾಧ್ಯತೆ', ml: 'കനത്ത മഴയ്ക്ക് സാധ്യത', as: 'প্ৰবল বৰষুণৰ সম্ভাৱনা' },
  flood: { en: 'Flood risk', hi: 'बाढ़ का खतरा', mr: 'पुराचा धोका', pa: 'ਹੜ੍ਹ ਦਾ ਖ਼ਤਰਾ', gu: 'પૂરનું જોખમ', te: 'వరద ప్రమాదం', kn: 'ಪ್ರವಾಹದ ಅಪಾಯ', ml: 'വെള്ളപ്പൊക്ക സാധ്യത', as: 'বানপানীৰ বিপদ' },
  hail: { en: 'Thunderstorm or hail expected', hi: 'आँधी-तूफ़ान या ओले की संभावना', mr: 'वादळ किंवा गारपिटीची शक्यता', pa: 'ਹਨੇਰੀ ਜਾਂ ਗੜਿਆਂ ਦੀ ਸੰਭਾਵਨਾ', gu: 'વાવાઝોડું કે કરાની શક્યતા', te: 'ఉరుములతో గాలివాన లేదా వడగళ్ల అవకాశం', kn: 'ಗುಡುಗು ಸಹಿತ ಮಳೆ ಅಥವಾ ಆಲಿಕಲ್ಲಿನ ಸಾಧ್ಯತೆ', ml: 'ഇടിമിന്നലോ ആലിപ്പഴമോ സാധ്യത', as: 'বজ্ৰপাত বা শিলাবৃষ্টিৰ সম্ভাৱনা' },
  cyclone: { en: 'Cyclone warning', hi: 'चक्रवात की चेतावनी', mr: 'चक्रीवादळाचा इशारा', pa: 'ਚੱਕਰਵਾਤ ਦੀ ਚੇਤਾਵਨੀ', gu: 'ચક્રવાતની ચેતવણી', te: 'తుఫాను హెచ్చరిక', kn: 'ಚಂಡಮಾರುತದ ಎಚ್ಚರಿಕೆ', ml: 'ചുഴലിക്കാറ്റ് മുന്നറിയിപ്പ്', as: 'ঘূৰ্ণীবতাহৰ সতৰ্কবাণী' },
  frost: { en: 'Frost or cold night expected', hi: 'पाला या ठंडी रात की संभावना', mr: 'हिम किंवा थंड रात्रीची शक्यता', pa: 'ਕੋਰਾ ਜਾਂ ਠੰਢੀ ਰਾਤ ਦੀ ਸੰਭਾਵਨਾ', gu: 'હિમ કે ઠંડી રાતની શક્યતા', te: 'మంచు లేదా చల్లని రాత్రి అవకాశం', kn: 'ಹಿಮ ಅಥವಾ ತಣ್ಣನೆಯ ರಾತ್ರಿಯ ಸಾಧ್ಯತೆ', ml: 'മഞ്ഞോ തണുത്ത രാത്രിയോ സാധ്യത', as: 'কুঁৱলী-চেঁচা বা ঠাণ্ডা ৰাতিৰ সম্ভাৱনা' },
  heatwave: { en: 'Heatwave expected', hi: 'लू की संभावना', mr: 'उष्णतेच्या लाटेची शक्यता', pa: 'ਲੂ ਦੀ ਸੰਭਾਵਨਾ', gu: 'લૂની શક્યતા', te: 'వడగాలుల అవకాశం', kn: 'ಬಿಸಿಗಾಳಿಯ ಸಾಧ್ಯತೆ', ml: 'ഉഷ്ണതരംഗ സാധ്യത', as: 'তাপপ্ৰবাহৰ সম্ভাৱনা' },
  dry_spell: { en: 'No rain for many days', hi: 'कई दिन बारिश नहीं', mr: 'अनेक दिवस पाऊस नाही', pa: 'ਕਈ ਦਿਨ ਮੀਂਹ ਨਹੀਂ', gu: 'ઘણા દિવસ વરસાદ નહીં', te: 'చాలా రోజులు వర్షం లేదు', kn: 'ಹಲವು ದಿನ ಮಳೆ ಇಲ್ಲ', ml: 'ഏറെ ദിവസം മഴയില്ല', as: 'বহু দিন বৰষুণ নাই' },
  high_wind: { en: 'Strong wind expected', hi: 'तेज़ हवा की संभावना', mr: 'जोरदार वाऱ्याची शक्यता', pa: 'ਤੇਜ਼ ਹਵਾ ਦੀ ਸੰਭਾਵਨਾ', gu: 'તેજ પવનની શક્યતા', te: 'బలమైన గాలుల అవకాశం', kn: 'ಬಲವಾದ ಗಾಳಿಯ ಸಾಧ್ಯತೆ', ml: 'ശക്തമായ കാറ്റിന് സാധ്യത', as: 'প্ৰবল বতাহৰ সম্ভাৱনা' },
  pest: { en: 'Pest risk', hi: 'कीट का खतरा', mr: 'किडीचा धोका', pa: 'ਕੀੜੇ ਦਾ ਖ਼ਤਰਾ', gu: 'જીવાતનું જોખમ', te: 'పురుగుల ప్రమాదం', kn: 'ಕೀಟದ ಅಪಾಯ', ml: 'കീടബാധ സാധ്യത', as: 'কীট-পতংগৰ বিপদ' },
};

/** "<title>: <from> to <to>" in the farmer's language; dates stay ISO for now (A11 formats them). */
// mr: A37a draft; pa, gu: A37b drafts. PLACEHOLDER — native speakers to verify.
export const WHEN: I18nText = { en: '{{from}} to {{to}}', hi: '{{from}} से {{to}}', mr: '{{from}} ते {{to}}', pa: '{{from}} ਤੋਂ {{to}}', gu: '{{from}} થી {{to}}', te: '{{from}} నుండి {{to}}', kn: '{{from}} ರಿಂದ {{to}}', ml: '{{from}} മുതൽ {{to}} വരെ', as: '{{from}}ৰ পৰা {{to}}লৈ' };
export const OPEN_APP: I18nText = { en: 'Open the app to see what to do.', hi: 'क्या करें, यह ऐप में देखें।', mr: 'काय करावे ते अॅपमध्ये पाहा.', pa: 'ਕੀ ਕਰਨਾ ਹੈ, ਐਪ ਵਿੱਚ ਵੇਖੋ।', gu: 'શું કરવું, તે એપમાં જુઓ.', te: 'ఏం చేయాలో యాప్‌లో చూడండి.', kn: 'ಏನು ಮಾಡಬೇಕು ಎಂದು ಆಪ್‌ನಲ್ಲಿ ನೋಡಿ.', ml: 'എന്ത് ചെയ്യണമെന്ന് ആപ്പിൽ കാണുക.', as: 'কি কৰিব লাগে এপত চাওক।' };

/** The text in `lang`, else its fallback chain (te/kn/ml → English first, others → Hindi). */
export const pick = (t: I18nText, lang: string): string => {
  const rec = t as Record<string, string>;
  for (const l of fallbackChain(lang as LanguageCode)) if (rec[l]) return rec[l];
  return t.hi ?? t.en;
};
export const fillText = (s: string, v: Record<string, string>): string => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => v[k] ?? '');
