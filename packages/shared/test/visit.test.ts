import { describe, expect, it } from 'vitest';
import { farmLog } from '../src';

const AT = new Date('2026-12-19T00:00:00Z');

describe('A36 visit log', () => {
  it('a visit needs the agent and a purpose; the plot is optional', () => {
    const v = { kind: 'visit', date: '2026-12-19', agentUid: 'u-agent', purpose: 'onboarding', outcome: 'Added to the app', nextVisitOn: '2027-01-05', createdAt: AT, updatedAt: AT, schemaVersion: 1 };
    expect(farmLog.safeParse(v).success).toBe(true);
    expect(farmLog.safeParse({ ...v, plotId: 'p1' }).success).toBe(true);
    expect(farmLog.safeParse({ ...v, purpose: 'chat' }).success).toBe(false);
    const { agentUid: _a, ...noAgent } = v;
    expect(farmLog.safeParse(noAgent).success).toBe(false);
  });
});
