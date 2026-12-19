export interface Phase1NavItem {
  id: string;
  href: string;
  titleKey: 'dashboard' | 'approvals' | 'farmers' | 'requests' | 'bookingsDispatch' | 'partners' | 'landVerify' | 'rateCards' | 'setupPipeline' | 'content' | 'health' | 'ml' | 'privacyOperations' | 'auditLog' | 'zonesStaff' | 'supportInbox' | 'schemesDesk' | 'insuranceDesk' | 'marketplace' | 'callList' | 'cropLibrary' | 'carePlans' | 'rulesBench' | 'riskCalendars' | 'weatherCentre' | 'buyersDir' | 'translations';
  screenId: string;
}

export interface LaterNavItem {
  slug: string;
  titleKey:
    | 'supportInbox'
    | 'plotsMap'
    | 'cropLibrary'
    | 'careBuilder'
    | 'rulesBench'
    | 'riskCalendars'
    | 'weatherCentre'
    | 'broadcasts'
    | 'templatesVoice'
    | 'mandiBuyers'
    | 'schemesDesk'
    | 'insuranceDesk'
    | 'translations'
    | 'cropDoctor'
    | 'settingsAudit';
  screenId: string;
  phase: 'phase2' | 'phase3' | 'later';
}

export const PHASE1_NAV_ITEMS: readonly Phase1NavItem[] = [
  { id: 'dashboard', href: '/dashboard', titleKey: 'dashboard', screenId: 'C02' },
  { id: 'approvals', href: '/approvals', titleKey: 'approvals', screenId: 'C03' },
  { id: 'farmers', href: '/farmers', titleKey: 'farmers', screenId: 'C05' },
  { id: 'requests', href: '/requests', titleKey: 'requests', screenId: 'C11' },
  { id: 'support', href: '/support', titleKey: 'supportInbox', screenId: 'C04' },
  { id: 'callList', href: '/call-list', titleKey: 'callList', screenId: 'K4' },
  // A29: Phase 2 operations (C16–C19).
  { id: 'marketplace', href: '/marketplace', titleKey: 'marketplace', screenId: 'K4' },
  { id: 'buyers', href: '/buyers', titleKey: 'buyersDir', screenId: 'C20' },
  { id: 'schemesDesk', href: '/schemes-desk', titleKey: 'schemesDesk', screenId: 'C21' },
  { id: 'insuranceDesk', href: '/insurance-desk', titleKey: 'insuranceDesk', screenId: 'C22' },
  { id: 'bookings', href: '/bookings', titleKey: 'bookingsDispatch', screenId: 'C16' },
  { id: 'partners', href: '/partners', titleKey: 'partners', screenId: 'C17' },
  // B19: land listings to verify.
  { id: 'land', href: '/land', titleKey: 'landVerify', screenId: 'C27' },
  { id: 'rateCards', href: '/rate-cards', titleKey: 'rateCards', screenId: 'C18' },
  { id: 'setupPipeline', href: '/setup-pipeline', titleKey: 'setupPipeline', screenId: 'C19' },
  { id: 'content', href: '/content', titleKey: 'content', screenId: 'C10' },
  { id: 'cropLibrary', href: '/crop-library', titleKey: 'cropLibrary', screenId: 'C09' },
  { id: 'carePlans', href: '/care-plans', titleKey: 'carePlans', screenId: 'C10' },
  { id: 'rulesBench', href: '/rules-bench', titleKey: 'rulesBench', screenId: 'C11' },
  { id: 'riskCalendars', href: '/risk-calendars', titleKey: 'riskCalendars', screenId: 'C12' },
  { id: 'weatherCentre', href: '/weather-centre', titleKey: 'weatherCentre', screenId: 'C13' },
  { id: 'health', href: '/health', titleKey: 'health', screenId: 'C11' },
  { id: 'ml', href: '/ml', titleKey: 'ml', screenId: 'K1' },
  // K2: privacy operations and the audit log.
  { id: 'translations', href: '/translations', titleKey: 'translations', screenId: 'C24' },
  { id: 'privacy', href: '/privacy', titleKey: 'privacyOperations', screenId: 'C23' },
  { id: 'audit', href: '/audit', titleKey: 'auditLog', screenId: 'C25' },
  // K3: zones and staff (admin only).
  { id: 'zones', href: '/zones', titleKey: 'zonesStaff', screenId: 'C08' },
];

/** Pages only admins may open (the Worker checks again); zone managers do not see them in the menu. */
export const ADMIN_ONLY_PAGES: readonly string[] = ['audit', 'zones'];

/** Role guard for a console page by nav id (K2 AC: tested). */
export function canOpenPage(role: 'admin' | 'zone_manager', id: string): boolean {
  return role === 'admin' || !ADMIN_ONLY_PAGES.includes(id);
}

/**
 * Every later-phase console page from PRD §4A ("Everything else stays visible
 * in the interface as Coming soon") + §7 settings & audit log.
 */
export const LATER_NAV_ITEMS: readonly LaterNavItem[] = [
  { slug: 'plots-map', titleKey: 'plotsMap', screenId: 'C07', phase: 'phase2' },
  { slug: 'broadcasts', titleKey: 'broadcasts', screenId: 'C14', phase: 'phase2' },
  { slug: 'templates-voice', titleKey: 'templatesVoice', screenId: 'C15', phase: 'phase2' },
  { slug: 'settings-audit', titleKey: 'settingsAudit', screenId: 'C25', phase: 'phase2' },
  { slug: 'crop-doctor', titleKey: 'cropDoctor', screenId: 'C26', phase: 'later' },
];

export function findLaterNavItem(slug: string): LaterNavItem | undefined {
  return LATER_NAV_ITEMS.find((item) => item.slug === slug);
}
