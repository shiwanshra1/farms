import type { IconName } from '@/components/Icon';

/** The Coming soon sheet shows its entries under these headings, in this order. */
export const SOON_GROUPS = ['tools', 'market', 'services', 'account'] as const;
export type SoonGroup = (typeof SOON_GROUPS)[number];

/**
 * Every later-phase entry the app shows as Coming soon (PRD §4A "Everything else stays visible").
 * Each opens the shared screen `/soon/<key>`; names and one-liners live under `soon.<key>` in i18n.
 */
export const SOON = {
  crop_doctor: { icon: 'stethoscope', place: 'today', group: 'tools' },
  assistant: { icon: 'microphone', place: 'today', group: 'tools' },
  log_problem: { icon: 'alert-circle-outline', place: 'farm', group: 'tools' },
  log_harvest: { icon: 'basket-outline', place: 'farm', group: 'tools' },
  harvest_feedback: { icon: 'star-outline', place: 'farm', group: 'tools' },
  rotation: { icon: 'sync', place: 'farm', group: 'tools' },
  organic: { icon: 'leaf', place: 'farm', group: 'tools' },
  book_workers: { icon: 'account-hard-hat', place: 'seva', group: 'services' },
  drone_booking: { icon: 'quadcopter', place: 'seva', group: 'services' },
  setup_projects: { icon: 'file-document-edit-outline', place: 'seva', group: 'services' },
  pay_in_app: { icon: 'cash-fast', place: 'seva', group: 'market' },
  sell_produce: { icon: 'storefront-outline', place: 'mandi', group: 'market' },
  buyers: { icon: 'account-search-outline', place: 'mandi', group: 'market' },
  brand: { icon: 'package-variant', place: 'mandi', group: 'market' },
  add_policy: { icon: 'shield-plus-outline', place: 'me', group: 'account' },
  nominate: { icon: 'account-heart-outline', place: 'me', group: 'account' },
  more_languages: { icon: 'translate', place: 'me', group: 'account' },
  certification: { icon: 'certificate-outline', place: 'me', group: 'services' },
  agent_mode: { icon: 'badge-account-outline', place: 'me', group: 'account' },
  partner_app: { icon: 'handshake-outline', place: 'me', group: 'account' },
  abroad: { icon: 'earth', place: 'about', group: 'account' },
} as const satisfies Record<string, { icon: IconName; place: 'today' | 'farm' | 'seva' | 'mandi' | 'me' | 'about'; group: SoonGroup }>;

export type SoonKey = keyof typeof SOON;
export type SoonPlace = (typeof SOON)[SoonKey]['place'];

export const isSoonKey = (k: unknown): k is SoonKey => typeof k === 'string' && Object.hasOwn(SOON, k);

/** The entries shown in one place, in list order. */
export const soonIn = (place: SoonPlace): SoonKey[] => (Object.keys(SOON) as SoonKey[]).filter((k) => SOON[k].place === place);

/** Entries for one or more places (or all), grouped for the sheet; empty groups are left out. */
export const soonGrouped = (places: readonly SoonPlace[] | 'all') => {
  const keys = (Object.keys(SOON) as SoonKey[]).filter((k) => places === 'all' || places.includes(SOON[k].place));
  return SOON_GROUPS.map((g) => ({ group: g, keys: keys.filter((k) => SOON[k].group === g) })).filter((x) => x.keys.length > 0);
};
