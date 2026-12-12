import { consentDoc, draftConsent, isUsable, noticeFor, NOTICE_VERSION } from '../consent';

const now = new Date('2026-12-12T10:00:00Z');

describe('consent draft (F02)', () => {
  it('always includes core and starts every optional purpose off', () => {
    expect(draftConsent([], 'hi', now).purposes).toEqual(['core']);
  });

  it('adds only optional purposes the farmer switched on', () => {
    const d = draftConsent(['offers', 'whatsapp_alerts', 'core'], 'en', now);
    expect(d.purposes).toEqual(['core', 'whatsapp_alerts', 'offers']);
    expect(d).toMatchObject({ noticeVersion: NOTICE_VERSION, language: 'en', agreedAt: now.toISOString() });
  });

  it('rejects a saved draft without core or for an old notice', () => {
    const d = draftConsent([], 'hi', now);
    expect(isUsable(d)).toBe(true);
    expect(isUsable({ ...d, purposes: ['offers'] })).toBe(false);
    expect(isUsable({ ...d, noticeVersion: 'old' })).toBe(false);
    expect(isUsable(null)).toBe(false);
  });

  it('builds a record with notice version, purposes, language, method and time', () => {
    const doc = consentDoc(draftConsent(['research_pseudonymised'], 'hi', now), now);
    expect(doc).toMatchObject({
      noticeVersion: NOTICE_VERSION,
      purposes: ['core', 'research_pseudonymised'],
      language: 'hi',
      method: 'app',
      at: now,
      schemaVersion: 1,
    });
  });

  it('refuses to build a record without core', () => {
    expect(() => consentDoc({ ...draftConsent([], 'hi', now), purposes: [] }, now)).toThrow();
  });

  it('shows the notice in the nearest language we have', () => {
    expect(noticeFor('hi').lang).toBe('hi');
    expect(noticeFor('en').lang).toBe('en');
    expect(noticeFor('pa').lang).toBe('hi');
    expect(noticeFor('en').sections.length).toBeGreaterThan(0);
  });
});
