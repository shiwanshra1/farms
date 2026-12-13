import type { I18nText } from '@anvaddya/shared';

/** Free in-window WhatsApp replies (B12). Template texts live in Meta, not here. */
export const WA_TEXT = {
  verified: { en: 'Verified. Go back to the Anvaddya app.', hi: 'सत्यापित हो गया। Anvaddya ऐप पर वापस जाएँ।' },
  badCode: { en: 'This code has expired. Ask for a new one in the app.', hi: 'यह कोड पुराना हो गया है। ऐप में नया कोड लें।' },
  tooMany: { en: 'Too many tries today. Please try again tomorrow.', hi: 'आज बहुत बार कोशिश हुई। कृपया कल फिर कोशिश करें।' },
  stopped: {
    en: 'You will no longer get alerts on WhatsApp. You can turn them on again in the app under My data and privacy.',
    hi: 'अब आपको WhatsApp पर अलर्ट नहीं मिलेंगे। ऐप में "मेरा डेटा और निजता" में इन्हें फिर से चालू कर सकते हैं।',
  },
} satisfies Record<string, I18nText>;
