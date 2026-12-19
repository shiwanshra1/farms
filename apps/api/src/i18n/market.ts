import type { I18nText } from '@anvaddya/shared';

type T = I18nText;

/** B18 marketplace push texts (Hindi first; the phone shows them as sent). */
export const NEW_ORDER: T = { hi: 'नया ऑर्डर: {{item}}', en: 'New order: {{item}}' };
export const NEW_ORDER_BODY: T = { hi: 'पास का ख़रीदार {{qty}} चाहता है। पहले मानने वाले को मिलेगा।', en: 'A buyer near you wants {{qty}}. The first to accept gets it.' };
export const ORDER_ACCEPTED: T = { hi: 'आपका ऑर्डर मान लिया गया', en: 'Your order was accepted' };
export const ORDER_ACCEPTED_BODY: T = { hi: 'विक्रेता का नाम और फ़ोन ऑर्डर में देखें।', en: 'See the seller’s name and phone in the order.' };
export const ORDER_TEAM: T = { hi: 'हमारी टीम विक्रेता ढूँढ रही है', en: 'Our team is finding a seller' };
export const ORDER_TEAM_BODY: T = { hi: 'पास में किसी ने ऑर्डर नहीं लिया। हम आपसे संपर्क करेंगे।', en: 'No one nearby took the order yet. We will contact you.' };
export const ORDER_STEP: Record<'ready' | 'handed_over' | 'paid', T> = {
  ready: { hi: 'आपका सामान तैयार है', en: 'Your order is ready' },
  handed_over: { hi: 'सामान सौंप दिया गया', en: 'Order handed over' },
  paid: { hi: 'भुगतान मिल गया', en: 'Payment received' },
};
export { fill } from './bookings';
