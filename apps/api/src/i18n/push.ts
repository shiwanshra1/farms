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
const packs: Partial<Record<LanguageCode, PushText>> = { en, hi };

export function pushText(lang: LanguageCode | undefined): PushText {
  for (const l of fallbackChain(lang ?? 'hi')) {
    const p = packs[l];
    if (p) return p;
  }
  return hi;
}
