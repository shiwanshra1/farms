import { fallbackChain } from '@anvaddya/i18n';
import type { LanguageCode, SuggestionKind } from '@anvaddya/shared';

/**
 * UX 1.1 §11: texts for `home.suggestions` (titleKey / bodyKey / action.label =
 * `suggest.<kind>.title|body|action`). Params arrive as ids (crop id, `YYYY-MM`, threat, task kind,
 * 'today' | 'tomorrow'); the app turns those into words in the farmer's language before filling
 * these templates (U8 mirrors this file). Every key in en and hi.
 */
type Pack = Record<SuggestionKind, { title: string; body: string; action: string }>;

const en: Pack = {
  price_rising: { title: '{{crop}} prices may rise', body: '{{crop}} prices here usually rise by {{month}} (+{{pct}}%).', action: 'See prices' },
  hold: { title: 'Store your {{crop}} if you can', body: 'Store {{crop}} till {{month}} if you can: likely ₹{{gain}}/qtl more.', action: 'See prices' },
  sell_now: { title: 'Good day to sell {{crop}}', body: '{{crop}} is high today at ₹{{price}}/qtl. Prices may fall soon.', action: 'See prices' },
  task_due: { title: '{{task}} for {{crop}} {{when}}', body: 'Your {{crop}} needs {{task}} {{when}}. Mark it done when finished.', action: 'Open crop' },
  weather_prep: { title: 'Get ready: {{threat}}', body: '{{threat}} expected {{from}} to {{to}}. See what to do now.', action: 'See weather' },
  irrigate: { title: 'Irrigate {{crop}} this week', body: 'Soil is dry in your area. Irrigate {{crop}} this week.', action: 'Open crop' },
  next_crop: { title: 'Plan your next crop', body: '{{crop}} ends in {{days}} days. Ask us which crop fits your field next.', action: 'Plan next crop' },
  scheme: { title: 'Scheme closes soon', body: '{{scheme}} closes on {{date}}. We can help you apply.', action: 'See schemes' },
  insurance_deadline: { title: 'Insure your crop', body: '{{scheme}} enrolment closes on {{date}}.', action: 'See insurance' },
  complete_profile: { title: 'Add your village', body: 'Add your village to get local prices and weather.', action: 'Add village' },
  add_crop: { title: 'Add your crop', body: 'Tell us what you are growing to get reminders and prices.', action: 'Add crop' },
};
const hi: Pack = {
  price_rising: { title: '{{crop}} के भाव बढ़ सकते हैं', body: 'यहाँ {{crop}} के भाव आमतौर पर {{month}} तक बढ़ते हैं (+{{pct}}%)।', action: 'भाव देखें' },
  hold: { title: 'हो सके तो {{crop}} रोककर रखें', body: 'हो सके तो {{crop}} को {{month}} तक रखें: लगभग ₹{{gain}}/क्विंटल ज़्यादा मिल सकता है।', action: 'भाव देखें' },
  sell_now: { title: '{{crop}} बेचने का अच्छा दिन', body: 'आज {{crop}} का भाव ऊँचा है, ₹{{price}}/क्विंटल। भाव जल्द गिर सकते हैं।', action: 'भाव देखें' },
  task_due: { title: '{{crop}} में {{when}} {{task}}', body: 'आपकी {{crop}} में {{when}} {{task}} करना है। हो जाने पर पूरा दबाएँ।', action: 'फ़सल खोलें' },
  weather_prep: { title: 'तैयार रहें: {{threat}}', body: '{{from}} से {{to}} तक {{threat}} की आशंका। अभी क्या करें, देखें।', action: 'मौसम देखें' },
  irrigate: { title: 'इस हफ़्ते {{crop}} में सिंचाई करें', body: 'आपके इलाके में मिट्टी सूखी है। इस हफ़्ते {{crop}} में सिंचाई करें।', action: 'फ़सल खोलें' },
  next_crop: { title: 'अगली फ़सल की योजना बनाएँ', body: '{{crop}} {{days}} दिन में पूरी होगी। पूछें कि आपके खेत में आगे कौन-सी फ़सल ठीक रहेगी।', action: 'अगली फ़सल चुनें' },
  scheme: { title: 'योजना जल्द बंद होगी', body: '{{scheme}} {{date}} को बंद होगी। हम आवेदन में मदद कर सकते हैं।', action: 'योजनाएँ देखें' },
  insurance_deadline: { title: 'अपनी फ़सल का बीमा कराएँ', body: '{{scheme}} में नाम लिखाने की आख़िरी तारीख़ {{date}} है।', action: 'बीमा देखें' },
  complete_profile: { title: 'अपना गाँव जोड़ें', body: 'अपने इलाके के भाव और मौसम पाने के लिए गाँव जोड़ें।', action: 'गाँव जोड़ें' },
  add_crop: { title: 'अपनी फ़सल जोड़ें', body: 'याद दिलाने और भाव के लिए बताएँ कि आप क्या उगा रहे हैं।', action: 'फ़सल जोड़ें' },
};
export const SUGGEST_TEXT: Partial<Record<LanguageCode, Pack>> = { en, hi };

/** `suggest.<kind>.<part>` in the farmer's language (falls back to Hindi), with params filled in. */
export function suggestText(lang: LanguageCode | undefined, key: string, params: Record<string, string | number> = {}): string {
  const [, kind, part] = key.split('.') as [string, SuggestionKind, 'title' | 'body' | 'action'];
  let pack: Pack = hi;
  for (const l of fallbackChain(lang ?? 'hi')) {
    const p = SUGGEST_TEXT[l];
    if (p) {
      pack = p;
      break;
    }
  }
  const tpl = pack[kind]?.[part] ?? key;
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(params[k] ?? ''));
}
