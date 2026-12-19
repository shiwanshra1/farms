import { describe, expect, it } from 'vitest';
import { auditListRes } from '../src';

describe('K2 audit list contract', () => {
  it('parses a page with a cursor and the last page', () => {
    const row = { id: 'a1', actorUid: 'u1', action: 'privacy_export', target: 'f1', at: '2026-12-19T08:00:00.000Z', meta: { n: 2 } };
    expect(auditListRes.parse({ rows: [row], next: '2026-12-19T08:00:00.000Z|a1' }).rows[0]!.meta).toEqual({ n: 2 });
    expect(auditListRes.parse({ rows: [], next: null }).next).toBeNull();
    expect(auditListRes.safeParse({ rows: [{ ...row, at: undefined }], next: null }).success).toBe(false);
  });
});
