import { describe, expect, it } from 'vitest';
import { activePurposes, consentRecord, defaultPurposes, hasConsent, needsConsent } from '../src';

const now = new Date('2027-01-01T00:00:00Z');
const rec = {
  noticeVersion: 'v1',
  purposes: ['core', 'whatsapp_alerts'] as ('core' | 'whatsapp_alerts')[],
  language: 'hi' as const,
  method: 'app' as const,
  at: now,
  createdAt: now,
  updatedAt: now,
  schemaVersion: 1,
};

describe('consent', () => {
  it('starts with only core on', () => {
    expect(defaultPurposes()).toEqual(['core']);
  });
  it('needs consent when missing, outdated or core withdrawn', () => {
    expect(needsConsent(null, 'v1')).toBe(true);
    expect(needsConsent(rec, 'v2')).toBe(true);
    expect(needsConsent(rec, 'v1')).toBe(false);
    expect(needsConsent({ ...rec, withdrawnAt: now }, 'v1')).toBe(true);
  });
  it('honours partial and full withdrawal', () => {
    expect(hasConsent(rec, 'whatsapp_alerts')).toBe(true);
    expect(hasConsent(rec, 'offers')).toBe(false);
    expect(
      hasConsent(
        { ...rec, withdrawnAt: now, withdrawnPurposes: ['whatsapp_alerts'] },
        'whatsapp_alerts',
      ),
    ).toBe(false);
    expect(activePurposes({ ...rec, withdrawnAt: now, withdrawnPurposes: ['core'] })).toEqual([]);
  });
  it('validates records: core required, known method', () => {
    expect(consentRecord.safeParse(rec).success).toBe(true);
    expect(consentRecord.safeParse({ ...rec, purposes: ['offers'] }).success).toBe(false);
    expect(consentRecord.safeParse({ ...rec, method: 'agent_assisted' }).success).toBe(false);
  });
});
