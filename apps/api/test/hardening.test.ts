import { describe, expect, it, vi } from 'vitest';
import { errorEvent, parseDsn, reportError, scrub } from '../src/lib/sentry';
import { audit } from '../src/lib/audit';
import { auditReq } from '../src/routes/admin';

describe('B14 Sentry without personal data', () => {
  it('parses a DSN into the envelope URL and key', () => {
    expect(parseDsn('https://abc123@o1.ingest.sentry.io/4507')).toEqual({ url: 'https://o1.ingest.sentry.io/api/4507/envelope/', key: 'abc123' });
    expect(parseDsn(undefined)).toBeNull();
    expect(parseDsn('not a dsn')).toBeNull();
  });

  it('scrubs phones, emails, coordinates and tokens', () => {
    const s = scrub('farmer +91 98765 43210 ram@example.com at 25.761234,84.149912 token eyJhbGciOiJSUzI1NiIsImtpZCI6Ij');
    expect(s).not.toMatch(/98765|example|25\.76|84\.14|eyJhbGci/);
  });

  it('D0: scrubs a data.gov.in key from messages sent to Sentry', () => {
    const key = '579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b';
    const ev = errorEvent(new Error(`data.gov.in https://api.data.gov.in/resource/r?api-key=${key}&limit=5`), 'job:mandi');
    expect(JSON.stringify(ev)).not.toContain(key);
    expect(scrub(`x api-key=${key}`)).not.toContain(key);
  });

  it('sends only type, scrubbed message and where', () => {
    const ev = errorEvent(new TypeError('bad 9876543210'), 'POST /v1/x');
    expect(JSON.stringify(ev)).not.toContain('9876543210');
    expect(ev).toMatchObject({ level: 'error', tags: { where: 'POST /v1/x' } });
  });

  it('does nothing without a DSN, and never throws', async () => {
    const f = vi.fn(async () => {
      throw new Error('down');
    });
    await reportError({}, new Error('x'), 'w', f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    await expect(reportError({ SENTRY_DSN: 'https://k@s.io/1' }, new Error('x'), 'w', f as unknown as typeof fetch)).resolves.toBeUndefined();
    expect(f).toHaveBeenCalledOnce();
  });
});

describe('B14 audit log', () => {
  it('writes one D1 row with ids only', async () => {
    const run = vi.fn(async () => ({}));
    const bind = vi.fn(() => ({ run }));
    const DB = { prepare: vi.fn(() => ({ bind })) } as unknown as D1Database;
    await audit({ DB }, 'staff-1', 'approve_plan', 'rec-9', { n: 2 });
    expect(bind).toHaveBeenCalledWith(expect.any(String), 'staff-1', 'approve_plan', 'rec-9', expect.any(String), '{"n":2}');
    expect(run).toHaveBeenCalledOnce();
  });

  it('the console audit body refuses free text (no personal data)', () => {
    expect(auditReq.safeParse({ action: 'onboard_farmer', target: 'farmers/f_1', meta: { plots: 2 } }).success).toBe(true);
    expect(auditReq.safeParse({ action: 'note', target: 'f_1', meta: { name: 'Ram Kumar' } }).success).toBe(false);
    expect(auditReq.safeParse({ action: 'note', target: 'f_1', meta: { email: 'a@b.in' } }).success).toBe(false);
    expect(auditReq.safeParse({ action: 'Bad Action', target: 'f_1' }).success).toBe(false);
  });
});
