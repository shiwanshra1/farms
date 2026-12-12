import { z } from 'zod';
import { docMeta, id, instant } from './primitives';
import { languageCode } from './languages';

/**
 * DPDP Act 2023 consent (PRD §10, TRD §7.1).
 *
 * - `core` is required; the others are optional and OFF until the farmer turns them on.
 * - A consent record is created once and never edited, except to mark a withdrawal.
 *   Changing purposes later creates a new record; the newest record is the current state.
 * - Each record pins the notice version the farmer saw, the language and the method.
 */
export const PURPOSES = ['core', 'whatsapp_alerts', 'research_pseudonymised', 'offers'] as const;
export const purpose = z.enum(PURPOSES);
export type Purpose = z.infer<typeof purpose>;

export const OPTIONAL_PURPOSES: readonly Purpose[] = [
  'whatsapp_alerts',
  'research_pseudonymised',
  'offers',
];

export const CONSENT_METHODS = ['app', 'whatsapp', 'agent_verbal'] as const;
export const consentMethod = z.enum(CONSENT_METHODS);
export type ConsentMethod = z.infer<typeof consentMethod>;

/** farmers/{farmerId}/consents/{consentId} */
export const consentRecord = z.object({
  /** Notice version from the content bundle (`notices.<lang>.<version>`). */
  noticeVersion: z.string().min(1),
  purposes: z
    .array(purpose)
    .min(1)
    .refine((p) => p.includes('core'), 'core purpose is required'),
  language: languageCode,
  method: consentMethod,
  at: instant,
  /** The agent who witnessed verbal consent. */
  witnessUid: id.optional(),
  withdrawnAt: instant.optional(),
  /** Purposes withdrawn; absent with `withdrawnAt` set means everything was withdrawn. */
  withdrawnPurposes: z.array(purpose).optional(),
  ...docMeta,
});
export type ConsentRecord = z.infer<typeof consentRecord>;

/** Optional purposes start off; only core is on (AGENTS.md: optional purposes default to off). */
export function defaultPurposes(): Purpose[] {
  return ['core'];
}

type ConsentState = Pick<ConsentRecord, 'purposes' | 'withdrawnAt' | 'withdrawnPurposes'>;

/** Purposes still in force on a record after any withdrawal. Withdrawing core withdraws all. */
export function activePurposes(record: ConsentState | null | undefined): Purpose[] {
  if (!record) return [];
  if (record.withdrawnAt && !record.withdrawnPurposes) return [];
  const withdrawn = new Set(record.withdrawnPurposes ?? []);
  if (withdrawn.has('core')) return [];
  return record.purposes.filter((p) => !withdrawn.has(p));
}

/** True when the farmer must see the notice and agree before using the app. */
export function needsConsent(
  latest: (ConsentState & Pick<ConsentRecord, 'noticeVersion'>) | null | undefined,
  currentNoticeVersion: string,
): boolean {
  return (
    !latest ||
    latest.noticeVersion !== currentNoticeVersion ||
    !activePurposes(latest).includes('core')
  );
}

/** May we use this farmer's data for this purpose right now? */
export function hasConsent(latest: ConsentState | null | undefined, p: Purpose): boolean {
  const active = activePurposes(latest);
  return active.includes('core') && active.includes(p);
}

/** DPDP rights requests are due 90 days after receipt; target 7 (PRD §10). */
export const DATA_REQUEST_DUE_DAYS = 90;
export const DATA_REQUEST_TARGET_DAYS = 7;
/** Erasure finishes within this many days of the request. */
export const ERASURE_SLA_DAYS = 30;
/** Inactive accounts are deleted after this, with a warning first. */
export const INACTIVITY_DELETE_DAYS = 365 * 3;
