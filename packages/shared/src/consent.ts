import { z } from 'zod';
import { instant } from './primitives';
import { languageCode } from './languages';

/**
 * DPDP Act 2023 consent model.
 *
 * - One required purpose (the core service) and separate optional ones.
 * - Offers are OFF by default.
 * - Consent records are append-only events: a change or withdrawal is a new
 *   event, so we can always prove what the farmer agreed to and when.
 * - Each event pins the notice version the farmer saw, in which language,
 *   and how it was given (app, WhatsApp, agent-assisted).
 */
export const CONSENT_PURPOSES = {
  core: {
    required: true,
    defaultOn: true,
    data: ['name', 'phone', 'language', 'village', 'plots', 'crops', 'logs'],
  },
  whatsappAlerts: { required: false, defaultOn: true, data: ['phone'] },
  research: { required: false, defaultOn: false, data: ['crops', 'logs', 'harvests (pseudonymised)'] },
  offers: { required: false, defaultOn: false, data: ['name', 'phone'] },
} as const;

export type ConsentPurpose = keyof typeof CONSENT_PURPOSES;
export const consentPurpose = z.enum(Object.keys(CONSENT_PURPOSES) as [ConsentPurpose, ...ConsentPurpose[]]);

/** Bump when the notice text changes; farmers re-consent on next open. */
export const CURRENT_NOTICE_VERSION = '2026-12-v1';

export const consentMethod = z.enum(['app', 'whatsapp', 'agent_assisted']);
export type ConsentMethod = z.infer<typeof consentMethod>;

export const consentPurposes = z.object({
  core: z.boolean(),
  whatsappAlerts: z.boolean(),
  research: z.boolean(),
  offers: z.boolean(),
});
export type ConsentPurposes = z.infer<typeof consentPurposes>;

/** farmers/{farmerId}/consents/{consentId}, append-only. */
export const consentEvent = z.object({
  action: z.enum(['grant', 'update', 'withdraw']),
  noticeVersion: z.string(),
  purposes: consentPurposes,
  language: languageCode,
  method: consentMethod,
  /** For agent-assisted consent: the agent's uid and the WhatsApp message id of the farmer's "HAAN". */
  agentUid: z.string().optional(),
  whatsappMessageId: z.string().optional(),
  ageConfirmed18: z.boolean(),
  at: instant,
});
export type ConsentEvent = z.infer<typeof consentEvent>;

/** Mirror kept on the farmer document so the app knows state in one read. */
export const consentSummary = z.object({
  noticeVersion: z.string(),
  purposes: consentPurposes,
  updatedAt: instant,
});
export type ConsentSummary = z.infer<typeof consentSummary>;

export function defaultPurposes(): ConsentPurposes {
  return {
    core: true,
    whatsappAlerts: CONSENT_PURPOSES.whatsappAlerts.defaultOn,
    research: CONSENT_PURPOSES.research.defaultOn,
    offers: CONSENT_PURPOSES.offers.defaultOn,
  };
}

/** True when the farmer must see the notice again before using the app. */
export function needsConsent(summary: ConsentSummary | undefined | null): boolean {
  return !summary || !summary.purposes.core || summary.noticeVersion !== CURRENT_NOTICE_VERSION;
}

/** May we use this farmer's data for this purpose right now? */
export function hasConsent(summary: ConsentSummary | undefined | null, purpose: ConsentPurpose): boolean {
  if (!summary || !summary.purposes.core) return false;
  return summary.purposes[purpose];
}

/** Withdrawing core consent withdraws everything. */
export function withdrawAll(): ConsentPurposes {
  return { core: false, whatsappAlerts: false, research: false, offers: false };
}

/** Folds an ordered list of events into the current summary. */
export function summarize(events: ConsentEvent[]): ConsentSummary | null {
  const last = events.at(-1);
  if (!last) return null;
  return { noticeVersion: last.noticeVersion, purposes: last.purposes, updatedAt: last.at };
}

/** DPDP data-principal rights, handled through dataRequests. */
export const DATA_REQUEST_TYPES = ['access', 'correction', 'erasure', 'nomination', 'grievance'] as const;
export const dataRequestType = z.enum(DATA_REQUEST_TYPES);
export type DataRequestType = z.infer<typeof dataRequestType>;

/** Outer limit in the DPDP Rules; aim to close in 7 days. */
export const DATA_REQUEST_DUE_DAYS = 90;
export const DATA_REQUEST_TARGET_DAYS = 7;
/** The deletion job erases a farmer within this many days of the request. */
export const ERASURE_SLA_DAYS = 30;
/** Inactive accounts are deleted after this, with a WhatsApp warning first. */
export const INACTIVITY_DELETE_DAYS = 365 * 3;
