import { describe, expect, it } from 'vitest';
import { landAnswerReq, landContact, landInterestReq, landPublic, landVerifyReq } from '../src';

const pub = { id: 'L1', kind: 'sell', areaAcres: 2.5, priceRs: 1500000, priceUnit: 'per_acre', waterSources: ['tubewell'], villageName: 'Rampur', districtId: 'up-ballia', stateId: 'UP', pin: { lat: 25.76, lng: 84.15 }, verified: true };

describe('B19 land contracts', () => {
  it('the public listing has no owner, record number or boundary, and is always verified', () => {
    const r = landPublic.parse({ ...pub, ownerNameOnRecord: 'Ram', landRecordNo: 'KH-1', boundary: [], ownerFarmerId: 'f1' });
    expect(Object.keys(r)).not.toEqual(expect.arrayContaining(['ownerNameOnRecord']));
    for (const k of ['ownerNameOnRecord', 'landRecordNo', 'boundary', 'ownerFarmerId', 'centroid']) expect(r).not.toHaveProperty(k);
    expect(landPublic.safeParse({ ...pub, verified: false }).success).toBe(false);
  });
  it('interest, answer and verify requests', () => {
    expect(landInterestReq.parse({ kind: 'lease_in', name: ' Asha ', phone: '+919800000002' }).name).toBe('Asha');
    expect(landInterestReq.safeParse({ kind: 'rent', name: 'A', phone: '+919800000002' }).success).toBe(false);
    expect(landInterestReq.safeParse({ kind: 'buy', name: 'A', phone: '98000' }).success).toBe(false);
    expect(landAnswerReq.parse({ accept: true })).toEqual({ accept: true });
    expect(landVerifyReq.safeParse({ status: 'pending_verification' }).success).toBe(false);
  });
  it('the contact carries both phones and the exact boundary', () => {
    const b = [{ lat: 25.7, lng: 84.1 }, { lat: 25.71, lng: 84.1 }, { lat: 25.71, lng: 84.11 }];
    const at = '2026-12-19T00:00:00.000Z';
    expect(landContact.parse({ ownerName: 'Ram', ownerPhone: '+919811111111', interestedName: 'Asha', interestedPhone: '+919800000002', boundary: b, createdAt: at, updatedAt: at, schemaVersion: 1 }).boundary).toHaveLength(3);
  });
});
