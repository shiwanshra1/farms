import type { I18nText } from '@anvaddya/shared';

/** Free in-window WhatsApp replies (B12). Template texts live in Meta, not here. */
export const WA_TEXT = {
  // mr: A37a draft; pa, gu: A37b drafts. PLACEHOLDER — native speakers to verify.
  verified: { en: 'Verified. Go back to the Anvaddya app.', hi: 'सत्यापित हो गया। Anvaddya ऐप पर वापस जाएँ।', mr: 'खात्री झाली. Anvaddya अॅपवर परत जा.', pa: 'ਪੁਸ਼ਟੀ ਹੋ ਗਈ। Anvaddya ਐਪ ਉੱਤੇ ਵਾਪਸ ਜਾਓ।', gu: 'ખાતરી થઈ ગઈ. Anvaddya એપ પર પાછા જાઓ.' },
  badCode: { en: 'This code has expired. Ask for a new one in the app.', hi: 'यह कोड पुराना हो गया है। ऐप में नया कोड लें।', mr: 'हा कोड संपला आहे. अॅपमध्ये नवीन कोड घ्या.', pa: 'ਇਹ ਕੋਡ ਮੁੱਕ ਗਿਆ ਹੈ। ਐਪ ਵਿੱਚ ਨਵਾਂ ਕੋਡ ਲਓ।', gu: 'આ કોડની મુદત પૂરી થઈ. એપમાં નવો કોડ લો.' },
  tooMany: { en: 'Too many tries today. Please try again tomorrow.', hi: 'आज बहुत बार कोशिश हुई। कृपया कल फिर कोशिश करें।', mr: 'आज खूप वेळा प्रयत्न झाले. कृपया उद्या पुन्हा प्रयत्न करा.', pa: 'ਅੱਜ ਬਹੁਤ ਵਾਰ ਕੋਸ਼ਿਸ਼ ਹੋਈ। ਕਿਰਪਾ ਕਰਕੇ ਕੱਲ੍ਹ ਫਿਰ ਕੋਸ਼ਿਸ਼ ਕਰੋ।', gu: 'આજે ઘણી વાર પ્રયાસ થયો. કૃપા કરી કાલે ફરી પ્રયાસ કરો.' },
  stopped: {
    en: 'You will no longer get alerts on WhatsApp. You can turn them on again in the app under My data and privacy.',
    hi: 'अब आपको WhatsApp पर अलर्ट नहीं मिलेंगे। ऐप में "मेरा डेटा और निजता" में इन्हें फिर से चालू कर सकते हैं।',
    mr: 'आता तुम्हाला WhatsApp वर इशारे मिळणार नाहीत. अॅपमध्ये "माझा डेटा आणि गोपनीयता" मध्ये ते पुन्हा चालू करू शकता.',
    pa: 'ਹੁਣ ਤੁਹਾਨੂੰ WhatsApp ਉੱਤੇ ਚੇਤਾਵਨੀਆਂ ਨਹੀਂ ਮਿਲਣਗੀਆਂ। ਐਪ ਵਿੱਚ "ਮੇਰਾ ਡਾਟਾ ਅਤੇ ਨਿੱਜਤਾ" ਵਿੱਚ ਇਨ੍ਹਾਂ ਨੂੰ ਫਿਰ ਚਾਲੂ ਕਰ ਸਕਦੇ ਹੋ।',
    gu: 'હવે તમને WhatsApp પર ચેતવણીઓ નહીં મળે. એપમાં "મારો ડેટા અને ગોપનીયતા" માં તેને ફરી ચાલુ કરી શકો છો.',
  },
} satisfies Record<string, I18nText>;
