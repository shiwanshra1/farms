import type { BookingService, I18nText } from '@anvaddya/shared';

/** B17 push texts. Partners get Hindi first (no language on the login yet); farmers get the same. */
// mr: PLACEHOLDER — native speaker to verify.
export const SERVICE_NAME: Record<BookingService, I18nText> = {
  labour: { en: 'Workers', hi: 'मज़दूर', mr: 'मजूर' },
  equipment: { en: 'Tractor / machine', hi: 'ट्रैक्टर / मशीन', mr: 'ट्रॅक्टर / यंत्र' },
  drone: { en: 'Drone spraying', hi: 'ड्रोन छिड़काव', mr: 'ड्रोन फवारणी' },
  expert_visit: { en: 'Expert visit', hi: 'विशेषज्ञ विज़िट', mr: 'तज्ज्ञ भेट' },
};
export const NEW_JOB: I18nText = { en: 'New job: {{service}}', hi: 'नया काम: {{service}}', mr: 'नवीन काम: {{service}}' };
export const JOB_BODY: I18nText = {
  en: '{{work}} on {{date}}. Open the app to accept.',
  hi: '{{date}} को {{work}}। मंज़ूर करने के लिए ऐप खोलें।',
  mr: '{{date}} रोजी {{work}}. स्वीकारण्यासाठी ॲप उघडा.',
};
export const TEAM_ARRANGING: I18nText = {
  en: 'Our team is arranging your booking',
  hi: 'आपकी बुकिंग हमारी टीम करवा रही है',
  mr: 'तुमची बुकिंग आमची टीम करत आहे',
};
export const TEAM_ARRANGING_BODY: I18nText = {
  en: 'No partner nearby took it yet. We will call you.',
  hi: 'पास का कोई साथी अभी नहीं मिला। हम आपको फ़ोन करेंगे।',
  mr: 'जवळचा कोणी भागीदार अजून मिळाला नाही. आम्ही तुम्हाला फोन करू.',
};
export const fill = (s: string, v: Record<string, string>) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => v[k] ?? '');

/** A28: pushes to the farmer as the partner moves the job forward. */
export const ON_THE_WAY: I18nText = { en: '{{name}} is on the way', hi: '{{name}} रास्ते में हैं', mr: '{{name}} रस्त्यात आहेत' };
export const WORK_DONE: I18nText = { en: 'Work done', hi: 'काम पूरा हुआ', mr: 'काम पूर्ण झाले' };
export const RATE_PARTNER: I18nText = { en: 'Please rate {{name}} in the app.', hi: 'ऐप में {{name}} को रेटिंग दें।', mr: 'ॲपमध्ये {{name}} यांना रेटिंग द्या.' };
export const OPEN_BOOKING: I18nText = { en: 'Open the app to see your booking.', hi: 'अपनी बुकिंग ऐप में देखें।', mr: 'तुमची बुकिंग ॲपमध्ये पाहा.' };
