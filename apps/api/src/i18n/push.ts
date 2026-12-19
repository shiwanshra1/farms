import { fallbackChain } from '@anvaddya/i18n';
import type { LanguageCode } from '@anvaddya/shared';

/** Push texts sent by the Worker. Every key in en and hi; other languages fall back (TRD §5). */
const en = {
  planReadyTitle: 'Your crop plan is ready',
  planReadyBody: 'Our team checked it for your field. Open the app to see it.',
};
type PushText = typeof en;
const hi: PushText = {
  planReadyTitle: 'आपकी फ़सल योजना तैयार है',
  planReadyBody: 'हमारी टीम ने इसे आपके खेत के लिए जाँच लिया है। देखने के लिए ऐप खोलें।',
};
// A37a: Marathi draft, PLACEHOLDER — native speaker to verify.
const mr: PushText = {
  planReadyTitle: 'तुमची पीक योजना तयार आहे',
  planReadyBody: 'आमच्या टीमने ती तुमच्या शेतासाठी तपासली आहे. पाहण्यासाठी अॅप उघडा.',
};
// A37b: Punjabi and Gujarati drafts, PLACEHOLDER — native speakers to verify.
const pa: PushText = {
  planReadyTitle: 'ਤੁਹਾਡੀ ਫ਼ਸਲ ਯੋਜਨਾ ਤਿਆਰ ਹੈ',
  planReadyBody: 'ਸਾਡੀ ਟੀਮ ਨੇ ਇਸਨੂੰ ਤੁਹਾਡੇ ਖੇਤ ਲਈ ਜਾਂਚ ਲਿਆ ਹੈ। ਵੇਖਣ ਲਈ ਐਪ ਖੋਲ੍ਹੋ।',
};
const gu: PushText = {
  planReadyTitle: 'તમારી પાક યોજના તૈયાર છે',
  planReadyBody: 'અમારી ટીમે તેને તમારા ખેતર માટે તપાસી લીધી છે. જોવા માટે એપ ખોલો.',
};
const packs: Partial<Record<LanguageCode, PushText>> = { en, hi, mr, pa, gu };

export function pushText(lang: LanguageCode | undefined): PushText {
  for (const l of fallbackChain(lang ?? 'hi')) {
    const p = packs[l];
    if (p) return p;
  }
  return hi;
}
