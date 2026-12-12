import { consentRecord, OPTIONAL_PURPOSES, type LanguageCode, type Purpose } from '@anvaddya/shared';
import { fallbackChain } from '@anvaddya/i18n';
import privacyNotice from '@anvaddya/content/data/privacyNotice.json';

export const NOTICE_VERSION: string = privacyNotice.version;

export interface NoticeText {
  title: string;
  summary: string;
  sections: { heading: string; body: string }[];
}

/** The notice in the farmer's language, or the nearest one we have (hi, then en). */
export function noticeFor(lang: LanguageCode): NoticeText & { lang: LanguageCode } {
  const texts = privacyNotice as unknown as Partial<Record<LanguageCode, NoticeText>>;
  for (const code of fallbackChain(lang)) {
    const text = texts[code];
    if (text) return { ...text, lang: code };
  }
  throw new Error('privacy notice has no en text');
}

export const noticeMeta = {
  effectiveDate: privacyNotice.effectiveDate,
  grievance: privacyNotice.grievanceContact,
};

/** What the farmer agreed to on F02, kept on the device until they sign in. */
export interface PendingConsent {
  noticeVersion: string;
  purposes: Purpose[];
  language: LanguageCode;
  /** ISO moment the farmer tapped I agree. */
  agreedAt: string;
}

/**
 * Agreeing always means the core purpose; optional purposes only when switched on.
 * Anything else in `optional` is ignored.
 */
export function draftConsent(optional: Purpose[], language: LanguageCode, now: Date): PendingConsent {
  const on = OPTIONAL_PURPOSES.filter((p) => optional.includes(p));
  return { noticeVersion: NOTICE_VERSION, purposes: ['core', ...on], language, agreedAt: now.toISOString() };
}

/** True when this saved draft can still be used (same notice, core included). */
export function isUsable(p: PendingConsent | null | undefined): p is PendingConsent {
  return !!p && p.noticeVersion === NOTICE_VERSION && p.purposes.includes('core');
}

/**
 * The Firestore document for `farmers/{farmerId}/consents/{id}`, validated with the shared
 * schema. The caller swaps `createdAt`/`updatedAt` for server timestamps when writing.
 */
export function consentDoc(p: PendingConsent, now: Date) {
  return consentRecord.parse({
    noticeVersion: p.noticeVersion,
    purposes: p.purposes,
    language: p.language,
    method: 'app',
    at: new Date(p.agreedAt),
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  });
}
