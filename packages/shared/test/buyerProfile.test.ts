import { describe, expect, it } from 'vitest';
import { bootstrapReq, buyerProfile, path } from '../src';

describe('A39 buyer sign-up contract', () => {
  it('bootstrap takes an optional sign-up role', () => {
    expect(bootstrapReq.parse({ language: 'hi', as: 'buyer' }).as).toBe('buyer');
    expect(bootstrapReq.parse({}).as).toBeUndefined();
    expect(bootstrapReq.safeParse({ as: 'admin' }).success).toBe(false);
  });
  it('a buyer profile: name, phone, village, district, cell, consent', () => {
    const p = { name: 'Asha', phone: '+919800000011', villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', cell: '873da1b2bffffff', consent: { noticeVersion: 'v1', at: '2026-12-19T10:00:00Z', language: 'hi' }, createdAt: '2026-12-19T10:00:00Z', updatedAt: '2026-12-19T10:00:00Z', schemaVersion: 1 };
    expect(buyerProfile.parse(p).name).toBe('Asha');
    expect(buyerProfile.safeParse({ ...p, phone: '98000' }).success).toBe(false);
    expect(buyerProfile.safeParse({ ...p, name: '' }).success).toBe(false);
    expect(path.buyerProfile('u1')).toBe('buyerProfiles/u1');
  });
});
