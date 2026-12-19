import type { Href } from 'expo-router';
import type { IconName } from '@/components/Icon';

/**
 * U3: one list for the hamburger menu and the More tab (UX 1.1 §4). Release-safe: never a dev or
 * Firestore entry (U1). Each label is `nav.<key>` in i18n.
 */
/** Headings of the grouped list on More, in order (`nav.group_<id>` in i18n). */
export const MENU_GROUPS = ['farm', 'services', 'account', 'about'] as const;
export type MenuGroup = (typeof MENU_GROUPS)[number];

export const MENU: readonly { key: string; icon: IconName; group: MenuGroup; href: Href }[] = [
  { key: 'farms', icon: 'map-outline', group: 'farm', href: '/farm' },
  { key: 'crops', icon: 'sprout-outline', group: 'farm', href: '/farm' },
  { key: 'organic', icon: 'leaf', group: 'farm', href: '/organic' },
  { key: 'requests', icon: 'clipboard-list-outline', group: 'farm', href: '/requests' },
  { key: 'schemes', icon: 'file-document-multiple-outline', group: 'services', href: '/schemes' },
  { key: 'insurance', icon: 'shield-check-outline', group: 'services', href: '/insurance' },
  { key: 'partner', icon: 'handshake-outline', group: 'services', href: '/partner' },
  { key: 'language', icon: 'translate', group: 'account', href: '/profile-edit' },
  { key: 'notifications', icon: 'bell-cog-outline', group: 'account', href: '/profile' },
  { key: 'privacy', icon: 'shield-account-outline', group: 'account', href: '/privacy' },
  { key: 'help', icon: 'message-text-outline', group: 'about', href: { pathname: '/message', params: { type: 'contact' } } },
  { key: 'about', icon: 'information-outline', group: 'about', href: '/profile' },
];

/** The five bottom-bar destinations; the centre button opens Crop Doctor (Coming soon). */
export const TABS = ['today', 'mandi', 'seva', 'more'] as const;
export type TabName = (typeof TABS)[number];
export const CROP_DOCTOR: Href = '/soon/crop_doctor';

/** Short code staff can read out on a call, e.g. "A1B2C3". */
export const farmerCode = (farmerId: string) => farmerId.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
