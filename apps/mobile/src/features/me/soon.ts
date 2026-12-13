import type { IconName } from '@/components/Icon';

/**
 * Every later-phase entry the app shows as Coming soon (PRD §4A "Everything else stays visible").
 * Each opens the shared screen `/soon/<key>`; names and one-liners live under `soon.<key>` in i18n.
 */
export const SOON = {
  crop_doctor: { icon: 'stethoscope', place: 'today' },
  assistant: { icon: 'microphone', place: 'today' },
  log_problem: { icon: 'alert-circle-outline', place: 'farm' },
  log_harvest: { icon: 'basket-outline', place: 'farm' },
  harvest_feedback: { icon: 'star-outline', place: 'farm' },
  rotation: { icon: 'sync', place: 'farm' },
  organic: { icon: 'leaf', place: 'farm' },
  book_workers: { icon: 'account-hard-hat', place: 'seva' },
  drone_booking: { icon: 'quadcopter', place: 'seva' },
  setup_projects: { icon: 'file-document-edit-outline', place: 'seva' },
  pay_in_app: { icon: 'cash-fast', place: 'seva' },
  sell_produce: { icon: 'storefront-outline', place: 'mandi' },
  buyers: { icon: 'account-search-outline', place: 'mandi' },
  brand: { icon: 'package-variant', place: 'mandi' },
  add_policy: { icon: 'shield-plus-outline', place: 'me' },
  nominate: { icon: 'account-heart-outline', place: 'me' },
  more_languages: { icon: 'translate', place: 'me' },
  certification: { icon: 'certificate-outline', place: 'me' },
  agent_mode: { icon: 'badge-account-outline', place: 'me' },
  partner_app: { icon: 'handshake-outline', place: 'me' },
  abroad: { icon: 'earth', place: 'about' },
} as const satisfies Record<string, { icon: IconName; place: 'today' | 'farm' | 'seva' | 'mandi' | 'me' | 'about' }>;

export type SoonKey = keyof typeof SOON;
export type SoonPlace = (typeof SOON)[SoonKey]['place'];

export const isSoonKey = (k: unknown): k is SoonKey => typeof k === 'string' && Object.hasOwn(SOON, k);

/** The entries shown in one place, in list order. */
export const soonIn = (place: SoonPlace): SoonKey[] => (Object.keys(SOON) as SoonKey[]).filter((k) => SOON[k].place === place);
