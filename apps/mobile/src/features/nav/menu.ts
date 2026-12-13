import type { Href } from 'expo-router';
import type { IconName } from '@/components/Icon';

/**
 * U3: one list for the hamburger menu and the More tab (UX 1.1 §4). Release-safe: never a dev or
 * Firestore entry (U1). Each label is `nav.<key>` in i18n.
 */
export const MENU: readonly { key: string; icon: IconName; href: Href }[] = [
  { key: 'farms', icon: 'map-outline', href: '/farm' },
  { key: 'crops', icon: 'sprout-outline', href: '/farm' },
  { key: 'requests', icon: 'clipboard-list-outline', href: '/requests' },
  { key: 'schemes', icon: 'file-document-multiple-outline', href: '/schemes' },
  { key: 'insurance', icon: 'shield-check-outline', href: '/insurance' },
  { key: 'language', icon: 'translate', href: '/profile-edit' },
  { key: 'notifications', icon: 'bell-cog-outline', href: '/profile' },
  { key: 'privacy', icon: 'shield-account-outline', href: '/privacy' },
  { key: 'help', icon: 'message-text-outline', href: { pathname: '/message', params: { type: 'contact' } } },
  { key: 'about', icon: 'information-outline', href: '/profile' },
];

/** The five bottom-bar destinations; the centre button opens Crop Doctor (Coming soon). */
export const TABS = ['today', 'mandi', 'seva', 'more'] as const;
export type TabName = (typeof TABS)[number];
export const CROP_DOCTOR: Href = '/soon/crop_doctor';

/** Short code staff can read out on a call, e.g. "A1B2C3". */
export const farmerCode = (farmerId: string) => farmerId.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
