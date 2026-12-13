import { fallbackChain } from '@anvaddya/i18n';
import type { LanguageCode, ServiceRequestType } from '@anvaddya/shared';

/** Service request email texts (B11, PRD §6.4A). Every key in en and hi; the founder gets en. */
const en = {
  subject: '[Anvaddya] {service} request — {district} — {name}',
  heading: 'New service request',
  requestId: 'Request ID',
  service: 'Service',
  farmer: 'Farmer',
  phone: 'Phone to call',
  accountPhone: 'Account phone',
  language: 'Language',
  location: 'Location',
  openMap: 'Open in Google Maps',
  accuracy: 'accuracy {m} m',
  plot: 'Plot',
  plotArea: '{area} acre',
  district: 'District / state',
  date: 'Requested date',
  flexible: 'Flexible',
  quantity: 'How much',
  hours: '{n} hours',
  workers: '{n} workers',
  acres: '{n} acres',
  details: 'Details',
  ref: 'Scheme',
  console: 'Open the farmer in the console',
  footer: 'Call the farmer within 24 hours, then set the status on the farmer page.',
  none: '—',
  types: {
    labour: 'Labour',
    equipment: 'Tractor / equipment',
    drone: 'Drone spraying',
    integrated_farm: 'Integrated farm setup',
    hydroponics: 'Hydroponic towers',
    drip: 'Drip irrigation',
    farmhouse: 'Farmhouse',
    expert_visit: 'Expert visit',
    scheme_help: 'Scheme help',
    insurance_help: 'Insurance help',
    contact: 'Contact us',
    privacy_access: 'Privacy: download my data',
    privacy_erasure: 'Privacy: delete my account',
    privacy_grievance: 'Privacy: complaint',
    other: 'Other',
    land_sell: 'Land: sell',
    land_buy: 'Land: buy',
    land_lease_in: 'Land: take on lease',
    land_lease_out: 'Land: give on lease',
  } satisfies Record<ServiceRequestType, string>,
};
export type EmailText = typeof en;
const hi: EmailText = {
  subject: '[Anvaddya] {service} अनुरोध — {district} — {name}',
  heading: 'नया सेवा अनुरोध',
  requestId: 'अनुरोध आईडी',
  service: 'सेवा',
  farmer: 'किसान',
  phone: 'कॉल करने का नंबर',
  accountPhone: 'खाते का नंबर',
  language: 'भाषा',
  location: 'जगह',
  openMap: 'Google Maps में खोलें',
  accuracy: 'सटीकता {m} मी',
  plot: 'खेत',
  plotArea: '{area} एकड़',
  district: 'ज़िला / राज्य',
  date: 'माँगी गई तारीख',
  flexible: 'कभी भी',
  quantity: 'कितना',
  hours: '{n} घंटे',
  workers: '{n} मज़दूर',
  acres: '{n} एकड़',
  details: 'विवरण',
  ref: 'योजना',
  console: 'कंसोल में किसान खोलें',
  footer: '24 घंटे में किसान को कॉल करें, फिर किसान पेज पर स्थिति बदलें।',
  none: '—',
  types: {
    labour: 'मज़दूर',
    equipment: 'ट्रैक्टर / उपकरण',
    drone: 'ड्रोन छिड़काव',
    integrated_farm: 'एकीकृत खेती सेटअप',
    hydroponics: 'हाइड्रोपोनिक टावर',
    drip: 'ड्रिप सिंचाई',
    farmhouse: 'फ़ार्महाउस',
    expert_visit: 'विशेषज्ञ विज़िट',
    scheme_help: 'योजना में मदद',
    insurance_help: 'बीमा में मदद',
    contact: 'संपर्क करें',
    privacy_access: 'निजता: मेरा डेटा',
    privacy_erasure: 'निजता: खाता हटाएँ',
    privacy_grievance: 'निजता: शिकायत',
    other: 'अन्य',
    land_sell: 'ज़मीन: बेचनी है',
    land_buy: 'ज़मीन: खरीदनी है',
    land_lease_in: 'ज़मीन: पट्टे पर लेनी है',
    land_lease_out: 'ज़मीन: पट्टे पर देनी है',
  },
};
const packs: Partial<Record<LanguageCode, EmailText>> = { en, hi };

export function emailText(lang: LanguageCode = 'en'): EmailText {
  for (const l of fallbackChain(lang)) {
    const p = packs[l];
    if (p) return p;
  }
  return en;
}

export const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
