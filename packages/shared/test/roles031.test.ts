import { describe, expect, it } from 'vitest';
import { bootstrapReq, bootstrapRes, isPersona, personaOf, rolesReq, signUpAsOf, user } from '../src';

describe('0.3.1 roles: one person can be farmer, buyer and farm worker', () => {
  it('maps the app words to roles and back', () => {
    expect(personaOf('worker')).toBe('partner');
    expect(personaOf('buyer')).toBe('buyer');
    expect(signUpAsOf('partner')).toBe('worker');
    expect(isPersona('farmer')).toBe(true);
    expect(isPersona('admin')).toBe(false);
  });

  it('rolesReq: adds roles and picks the one in use; never a staff role', () => {
    expect(rolesReq.parse({ active: 'buyer' })).toEqual({ add: [], active: 'buyer' });
    expect(rolesReq.parse({ add: ['farmer', 'worker'], active: 'worker' }).add).toEqual(['farmer', 'worker']);
    expect(rolesReq.safeParse({ active: 'admin' }).success).toBe(false);
    expect(rolesReq.safeParse({ add: ['agent'], active: 'farmer' }).success).toBe(false);
  });

  it('the user doc keeps all roles; bootstrap answers with them (empty for an old Worker)', () => {
    const base = { role: 'buyer', displayName: '', providers: ['google'], createdAt: '2026-12-19T00:00:00Z', updatedAt: '2026-12-19T00:00:00Z', schemaVersion: 1 };
    expect(user.parse({ ...base, roles: ['farmer', 'buyer', 'partner'] }).roles).toHaveLength(3);
    expect(user.safeParse({ ...base, roles: ['admin'] }).success).toBe(false);
    expect(bootstrapReq.parse({ askRoles: true }).askRoles).toBe(true);
    expect(bootstrapRes.parse({ uid: 'u', role: 'farmer', farmerId: null, claimsChanged: false }).roles).toEqual([]);
  });
});
