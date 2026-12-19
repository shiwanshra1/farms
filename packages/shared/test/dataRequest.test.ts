import { describe, expect, it } from 'vitest';
import { col, dataRequest, farmer, NOMINEE_RELATIONS, path } from '../src';

const AT = new Date('2026-12-19T00:00:00Z');

describe('A35 data requests and nominee relation', () => {
  it('a nomination request carries no personal data and has a due date', () => {
    const r = dataRequest.parse({ farmerId: 'f1', type: 'nomination', dueAt: '2027-03-19', status: 'open', createdAt: AT, updatedAt: AT, schemaVersion: 1 });
    expect(Object.keys(r).sort()).toEqual(['createdAt', 'dueAt', 'farmerId', 'schemaVersion', 'status', 'type', 'updatedAt']);
    expect(dataRequest.safeParse({ ...r, type: 'gossip' }).success).toBe(false);
    expect(path.dataRequest('d1')).toBe(`${col.dataRequests}/d1`);
    expect(path.policy('f1', 'p1')).toBe('farmers/f1/policies/p1');
  });
  it('nominee relation is one of the listed ones', () => {
    const shape = farmer.shape.nomineeRelation;
    expect(NOMINEE_RELATIONS).toContain('spouse');
    expect(shape.safeParse('daughter').success).toBe(true);
    expect(shape.safeParse('neighbour').success).toBe(false);
  });
});
