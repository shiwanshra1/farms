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
  task_due: { title: '{{crop}}: {{task}} {{when}}', body: 'Your {{crop}} needs {{task}} {{when}}. Mark it done when finished.', action: 'Open crop' },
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
// A37a: Marathi draft, PLACEHOLDER — native speaker to verify (mirrors the app's mr.ts suggest block).
const mr: Pack = {
  price_rising: { title: '{{crop}} चे भाव वाढू शकतात', body: 'इथे {{crop}} चे भाव साधारणपणे {{month}} पर्यंत वाढतात (+{{pct}}%).', action: 'भाव पाहा' },
  hold: { title: 'शक्य असल्यास {{crop}} थांबवून ठेवा', body: 'शक्य असल्यास {{crop}} {{month}} पर्यंत ठेवा: सुमारे ₹{{gain}}/क्विंटल जास्त मिळू शकतात.', action: 'भाव पाहा' },
  sell_now: { title: '{{crop}} विकण्याचा चांगला दिवस', body: 'आज {{crop}} चा भाव जास्त आहे, ₹{{price}}/क्विंटल. भाव लवकरच घसरू शकतात.', action: 'भाव पाहा' },
  task_due: { title: '{{crop}} मध्ये {{when}} {{task}}', body: 'तुमच्या {{crop}} मध्ये {{when}} {{task}} करायचे आहे. झाल्यावर पूर्ण दाबा.', action: 'पीक उघडा' },
  weather_prep: { title: 'तयार राहा: {{threat}}', body: '{{from}} ते {{to}} पर्यंत {{threat}} ची शक्यता. आत्ता काय करावे ते पाहा.', action: 'हवामान पाहा' },
  irrigate: { title: 'या आठवड्यात {{crop}} ला पाणी द्या', body: 'तुमच्या भागात माती कोरडी आहे. या आठवड्यात {{crop}} ला पाणी द्या.', action: 'पीक उघडा' },
  next_crop: { title: 'पुढच्या पिकाची योजना करा', body: '{{crop}} {{days}} दिवसांत पूर्ण होईल. तुमच्या शेतात पुढे कोणते पीक चांगले राहील ते विचारा.', action: 'पुढचे पीक निवडा' },
  scheme: { title: 'योजना लवकरच बंद होईल', body: '{{scheme}} {{date}} ला बंद होईल. आम्ही अर्जात मदत करू शकतो.', action: 'योजना पाहा' },
  insurance_deadline: { title: 'तुमच्या पिकाचा विमा काढा', body: '{{scheme}} मध्ये नाव नोंदवण्याची शेवटची तारीख {{date}} आहे.', action: 'विमा पाहा' },
  complete_profile: { title: 'तुमचे गाव जोडा', body: 'तुमच्या भागातील भाव आणि हवामान मिळवण्यासाठी गाव जोडा.', action: 'गाव जोडा' },
  add_crop: { title: 'तुमचे पीक जोडा', body: 'आठवण आणि भावासाठी तुम्ही काय पिकवत आहात ते सांगा.', action: 'पीक जोडा' },
};
// A37b: Punjabi draft, PLACEHOLDER — native speaker to verify (mirrors the app's pa.ts suggest block).
const pa: Pack = {
  price_rising: { title: '{{crop}} ਦੇ ਭਾਅ ਵਧ ਸਕਦੇ ਹਨ', body: 'ਇੱਥੇ {{crop}} ਦੇ ਭਾਅ ਆਮ ਤੌਰ ਤੇ {{month}} ਤੱਕ ਵਧਦੇ ਹਨ (+{{pct}}%)।', action: 'ਭਾਅ ਵੇਖੋ' },
  hold: { title: 'ਹੋ ਸਕੇ ਤਾਂ {{crop}} ਸੰਭਾਲ ਕੇ ਰੱਖੋ', body: 'ਹੋ ਸਕੇ ਤਾਂ {{crop}} ਨੂੰ {{month}} ਤੱਕ ਰੱਖੋ: ਲਗਭਗ ₹{{gain}}/ਕੁਇੰਟਲ ਵੱਧ ਮਿਲ ਸਕਦਾ ਹੈ।', action: 'ਭਾਅ ਵੇਖੋ' },
  sell_now: { title: '{{crop}} ਵੇਚਣ ਦਾ ਚੰਗਾ ਦਿਨ', body: 'ਅੱਜ {{crop}} ਦਾ ਭਾਅ ਉੱਚਾ ਹੈ, ₹{{price}}/ਕੁਇੰਟਲ। ਭਾਅ ਜਲਦੀ ਡਿੱਗ ਸਕਦੇ ਹਨ।', action: 'ਭਾਅ ਵੇਖੋ' },
  task_due: { title: '{{crop}} ਵਿੱਚ {{when}} {{task}}', body: 'ਤੁਹਾਡੀ {{crop}} ਵਿੱਚ {{when}} {{task}} ਕਰਨਾ ਹੈ। ਹੋ ਜਾਣ ਉੱਤੇ ਪੂਰਾ ਦਬਾਓ।', action: 'ਫ਼ਸਲ ਖੋਲ੍ਹੋ' },
  weather_prep: { title: 'ਤਿਆਰ ਰਹੋ: {{threat}}', body: '{{from}} ਤੋਂ {{to}} ਤੱਕ {{threat}} ਦਾ ਡਰ। ਹੁਣੇ ਕੀ ਕਰਨਾ ਹੈ, ਵੇਖੋ।', action: 'ਮੌਸਮ ਵੇਖੋ' },
  irrigate: { title: 'ਇਸ ਹਫ਼ਤੇ {{crop}} ਨੂੰ ਪਾਣੀ ਦਿਓ', body: 'ਤੁਹਾਡੇ ਇਲਾਕੇ ਵਿੱਚ ਮਿੱਟੀ ਸੁੱਕੀ ਹੈ। ਇਸ ਹਫ਼ਤੇ {{crop}} ਨੂੰ ਪਾਣੀ ਦਿਓ।', action: 'ਫ਼ਸਲ ਖੋਲ੍ਹੋ' },
  next_crop: { title: 'ਅਗਲੀ ਫ਼ਸਲ ਦੀ ਯੋਜਨਾ ਬਣਾਓ', body: '{{crop}} {{days}} ਦਿਨਾਂ ਵਿੱਚ ਪੂਰੀ ਹੋਵੇਗੀ। ਪੁੱਛੋ ਕਿ ਤੁਹਾਡੇ ਖੇਤ ਵਿੱਚ ਅੱਗੇ ਕਿਹੜੀ ਫ਼ਸਲ ਠੀਕ ਰਹੇਗੀ।', action: 'ਅਗਲੀ ਫ਼ਸਲ ਚੁਣੋ' },
  scheme: { title: 'ਸਕੀਮ ਜਲਦੀ ਬੰਦ ਹੋਵੇਗੀ', body: '{{scheme}} {{date}} ਨੂੰ ਬੰਦ ਹੋਵੇਗੀ। ਅਸੀਂ ਅਰਜ਼ੀ ਵਿੱਚ ਮਦਦ ਕਰ ਸਕਦੇ ਹਾਂ।', action: 'ਸਕੀਮਾਂ ਵੇਖੋ' },
  insurance_deadline: { title: 'ਆਪਣੀ ਫ਼ਸਲ ਦਾ ਬੀਮਾ ਕਰਾਓ', body: '{{scheme}} ਵਿੱਚ ਨਾਮ ਲਿਖਾਉਣ ਦੀ ਆਖਰੀ ਤਾਰੀਖ {{date}} ਹੈ।', action: 'ਬੀਮਾ ਵੇਖੋ' },
  complete_profile: { title: 'ਆਪਣਾ ਪਿੰਡ ਜੋੜੋ', body: 'ਆਪਣੇ ਇਲਾਕੇ ਦੇ ਭਾਅ ਅਤੇ ਮੌਸਮ ਲਈ ਪਿੰਡ ਜੋੜੋ।', action: 'ਪਿੰਡ ਜੋੜੋ' },
  add_crop: { title: 'ਆਪਣੀ ਫ਼ਸਲ ਜੋੜੋ', body: 'ਯਾਦ ਕਰਾਉਣ ਅਤੇ ਭਾਅ ਲਈ ਦੱਸੋ ਕਿ ਤੁਸੀਂ ਕੀ ਉਗਾ ਰਹੇ ਹੋ।', action: 'ਫ਼ਸਲ ਜੋੜੋ' },
};
// A37b: Gujarati draft, PLACEHOLDER — native speaker to verify (mirrors the app's gu.ts suggest block).
const gu: Pack = {
  price_rising: { title: '{{crop}} ના ભાવ વધી શકે છે', body: 'અહીં {{crop}} ના ભાવ સામાન્ય રીતે {{month}} સુધીમાં વધે છે (+{{pct}}%).', action: 'ભાવ જુઓ' },
  hold: { title: 'થઈ શકે તો {{crop}} સાચવી રાખો', body: 'થઈ શકે તો {{crop}} ને {{month}} સુધી રાખો: લગભગ ₹{{gain}}/ક્વિન્ટલ વધુ મળી શકે.', action: 'ભાવ જુઓ' },
  sell_now: { title: '{{crop}} વેચવાનો સારો દિવસ', body: 'આજે {{crop}} નો ભાવ ઊંચો છે, ₹{{price}}/ક્વિન્ટલ. ભાવ જલ્દી ઘટી શકે.', action: 'ભાવ જુઓ' },
  task_due: { title: '{{crop}} માં {{when}} {{task}}', body: 'તમારા {{crop}} માં {{when}} {{task}} કરવાનું છે. થઈ જાય ત્યારે પૂરું દબાવો.', action: 'પાક ખોલો' },
  weather_prep: { title: 'તૈયાર રહો: {{threat}}', body: '{{from}} થી {{to}} સુધી {{threat}} ની શક્યતા. હમણાં શું કરવું, જુઓ.', action: 'હવામાન જુઓ' },
  irrigate: { title: 'આ અઠવાડિયે {{crop}} ને પાણી આપો', body: 'તમારા વિસ્તારમાં માટી સૂકી છે. આ અઠવાડિયે {{crop}} ને પાણી આપો.', action: 'પાક ખોલો' },
  next_crop: { title: 'આગલા પાકનું આયોજન કરો', body: '{{crop}} {{days}} દિવસમાં પૂરો થશે. પૂછો કે તમારા ખેતરમાં આગળ કયો પાક સારો રહેશે.', action: 'આગલો પાક પસંદ કરો' },
  scheme: { title: 'યોજના જલ્દી બંધ થશે', body: '{{scheme}} {{date}} એ બંધ થશે. અમે અરજીમાં મદદ કરી શકીએ.', action: 'યોજનાઓ જુઓ' },
  insurance_deadline: { title: 'તમારા પાકનો વીમો લો', body: '{{scheme}} માં નામ નોંધાવવાની છેલ્લી તારીખ {{date}} છે.', action: 'વીમો જુઓ' },
  complete_profile: { title: 'તમારું ગામ ઉમેરો', body: 'તમારા વિસ્તારના ભાવ અને હવામાન માટે ગામ ઉમેરો.', action: 'ગામ ઉમેરો' },
  add_crop: { title: 'તમારો પાક ઉમેરો', body: 'યાદ કરાવવા અને ભાવ માટે કહો કે તમે શું ઉગાડો છો.', action: 'પાક ઉમેરો' },
};
export const SUGGEST_TEXT: Partial<Record<LanguageCode, Pack>> = { en, hi, mr, pa, gu };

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
