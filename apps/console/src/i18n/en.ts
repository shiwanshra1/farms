export const consoleEn = {
  brand: {
    name: 'Anvaddya Farms',
    subtitle: 'Operations Console',
  },
  auth: {
    signInHeading: 'Staff sign-in',
    signInBody:
      'Sign in with your Google staff account. Access is restricted to admins and zone managers.',
    continueGoogle: 'Sign in with Google',
    signingIn: 'Signing in…',
    loadingSession: 'Checking session…',
    signOut: 'Sign out',
    noAccessTitle: 'No access',
    noAccessBody:
      'Your account ({{email}}) has role "{{role}}" and does not have permission to open the operations console. Only admin and zone manager accounts can enter.',
    missingConfigTitle: 'Firebase web config missing',
    missingConfigBody:
      'Add NEXT_PUBLIC_FIREBASE_API_KEY, AUTH_DOMAIN, PROJECT_ID and APP_ID in apps/console/.env.local to enable Google sign-in.',
    signInError: 'Could not complete sign-in. Check your account or try again.',
    roleAdmin: 'Super admin',
    roleZoneManager: 'Zone manager',
    roleUnknown: 'unassigned',
  },
  header: {
    zoneLabel: 'Zone',
    allZones: 'All zones',
    searchPlaceholder: 'Search farmer name, phone, village…',
    languageLabel: 'Language',
  },
  nav: {
    phase1Group: 'Operations (Phase 1)',
    laterGroup: 'Platform (Coming soon)',
    soonBadge: 'Soon',
    dashboard: 'Analytics dashboard',
    approvals: 'Approvals queue',
    farmers: 'Farmers',
    supportInbox: 'Support inbox',
    plotsMap: 'Plots map',
    zonesStaff: 'Zones and staff',
    cropLibrary: 'Crop library',
    careBuilder: 'Care plan builder',
    rulesBench: 'Rules and test bench',
    riskCalendars: 'Risk calendars',
    weatherCentre: 'Weather centre',
    broadcasts: 'Broadcasts',
    templatesVoice: 'Templates and voice notes',
    bookingsDispatch: 'Bookings dispatch',
    partners: 'Partners',
    rateCards: 'Rate cards',
    setupPipeline: 'Setup pipeline',
    mandiBuyers: 'Mandi and buyers',
    schemesDesk: 'Schemes desk',
    insuranceDesk: 'Insurance desk',
    privacyOperations: 'Privacy operations',
    translations: 'Translations',
    cropDoctor: 'Crop Doctor review',
    settingsAudit: 'Settings & audit log',
  },
  soon: {
    badge: 'Coming soon',
    phaseLabel: 'Scheduled for {{phase}}',
    phase2: 'Phase 2',
    phase3: 'Phase 3',
    later: 'Future release',
    description:
      'This console workspace is part of the Anvaddya Farms roadmap and is intentionally read-only / disabled in Phase 1 so staff focus on farmer onboarding, approvals, and risk alerts.',
    backToDashboard: 'Back to dashboard',
  },
  pages: {
    dashboardTitle: 'Analytics dashboard',
    dashboardBody: 'KPI tiles, active crop mix, and plot map will be wired in step C7.',
    approvalsTitle: 'Approvals queue',
    approvalsBody:
      'Crop recommendation approvals and weather risk alert approvals will be wired in steps C5 and C6.',
    farmersTitle: 'Farmers',
    farmersBody:
      'Farmer directory, agent-assisted onboarding, and 20-row CSV import will be wired in step C4.',
    farmerDetailTitle: 'Farmer profile',
    farmerDetailBody:
      'Farmer 360 summary, consents, plots, crop plans, and service requests will be wired in step C4.',
  },
} as const;

type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

export type ConsoleMessages = DeepString<typeof consoleEn>;
