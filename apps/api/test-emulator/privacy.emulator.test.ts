/**
 * U10 acceptance on the emulators: the 1.1 personal fields (kisanId, upiId, KCC, PM-KISAN,
 * landRecordNo, cropPlans.costs, land request details) appear in the export and erasure removes them.
 */
import { describe, expect, it } from 'vitest';
import { Firestore, type FirebaseConfig } from '@anvaddya/server';
import { eraseFarmer, exportFarmer } from '../src/privacy/farmerData';

type NodeProcess = { env: Record<string, string | undefined> };
const proc = (globalThis as unknown as { process: NodeProcess }).process;
const cfg: FirebaseConfig = {
  projectId: proc.env.GCLOUD_PROJECT ?? 'demo-anvaddya-rules',
  authEmulatorHost: proc.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099',
  firestoreEmulatorHost: proc.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
};
const fs = new Firestore(cfg);
const F = `fpriv${Date.now()}`;
const U = `upriv${Date.now()}`;
const PHONE = `+9190${String(Date.now()).slice(-8)}`;

describe('privacy export and erasure (U10)', () => {
  it('exports the new fields, then erases every trace', async () => {
    await fs.set(`farmers/${F}`, { farmerId: F, authUid: U, phone: PHONE, name: 'Test', kisanId: 'KID-1234', upiId: 'test@upi', kccHolder: true, pmKisan: false });
    await fs.set(`farmers/${F}/plots/p1`, { name: 'North', landRecordNo: 'KH-77/2' });
    await fs.set(`farmers/${F}/cropPlans/c1`, { cropId: 'wheat', costs: { seed: 5000 } });
    await fs.set(`farmers/${F}/consents/k1`, { purposes: ['core'] });
    await fs.set(`serviceRequests/sr-${F}`, { farmerId: F, type: 'land_sell', land: { areaAcres: 2 } });
    await fs.set(`partners/${U}`, { uid: U, name: 'Ravi', phone: '+919800000001', status: 'pending' });
    await fs.set(`setupProjects/sp-${F}`, { farmerId: F, kind: 'drip', stage: 'quote', notes: 'Near the well', payments: [], payerMark: { amountRs: 500, at: new Date(), upiRef: 'UTR412345678' } });
    await fs.set(`bookings/bk-${F}`, { farmerId: F, service: 'labour', callPhone: '+919800000001', partnerRatingOfFarmer: 4 });
    await fs.set(`phoneIndex/${PHONE}`, { farmerId: F, uid: U });
    await fs.set(`emailIndex/${U}@example.test`, { uid: U });
    await fs.set(`users/${U}`, { role: 'farmer', farmerId: F });
    await fs.set(`home/${F}`, { crops: [] });
    await fs.set(`listings/l-${F}`, { sellerFarmerId: F, itemKey: 'straw', status: 'active' });
    await fs.set(`orders/os-${F}`, { buyerUid: 'u-other', sellerFarmerId: F, status: 'accepted', items: [] });
    await fs.set(`orders/os-${F}/private/contact`, { buyerName: 'Asha', buyerPhone: '+919800000002', sellerName: 'Test', sellerPhone: PHONE });
    await fs.set(`orders/ob-${F}`, { buyerUid: U, status: 'placed', items: [] });
    await fs.set(`orders/ob-${F}/private/buyer`, { name: 'Test', phone: PHONE });
    await fs.set(`farmers/${F}/policies/pol1`, { scheme: 'pmfby', policyNo: 'PM-1', insurer: 'AIC', cropId: 'wheat', season: 'rabi', year: 2026 });
    await fs.set(`dataRequests/dr-${F}`, { farmerId: F, type: 'nomination', dueAt: '2027-03-19', status: 'open' });
    await fs.set(`landListings/ll-${F}`, { ownerFarmerId: F, landRecordNo: 'KH-9', ownerNameOnRecord: 'Test', status: 'verified' });
    await fs.set(`landInterests/lg-${F}`, { ownerFarmerId: F, interestedUid: 'u-other', listingId: `ll-${F}`, status: 'accepted' });
    await fs.set(`landInterests/lg-${F}/private/contact`, { ownerName: 'Test', ownerPhone: PHONE });
    await fs.set(`landInterests/ls-${F}`, { ownerFarmerId: 'f-other', interestedUid: U, listingId: 'x', status: 'sent' });
    await fs.set(`landInterests/ls-${F}/private/interested`, { name: 'Test', phone: PHONE });

    const out = await exportFarmer(fs, F);
    expect(out.farmer).toMatchObject({ kisanId: 'KID-1234', upiId: 'test@upi', kccHolder: true, pmKisan: false });
    expect(out.records.plots!.p1).toMatchObject({ landRecordNo: 'KH-77/2' });
    expect(out.records.cropPlans!.c1).toMatchObject({ costs: { seed: 5000 } });
    expect(out.serviceRequests[`sr-${F}`]).toMatchObject({ land: { areaAcres: 2 } });
    expect(out.bookings[`bk-${F}`]).toMatchObject({ callPhone: '+919800000001' });
    expect(out.setupProjects[`sp-${F}`]).toMatchObject({ notes: 'Near the well' });
    expect(out.partner).toMatchObject({ name: 'Ravi' });
    expect(out.listings[`l-${F}`]).toMatchObject({ itemKey: 'straw' });
    expect(out.orders[`os-${F}`]).toMatchObject({ contact: { sellerPhone: PHONE } });
    expect(out.orders[`ob-${F}`]).toMatchObject({ buyerContact: { phone: PHONE } });
    expect(out.records.policies?.pol1).toMatchObject({ policyNo: 'PM-1' });
    expect(out.dataRequests[`dr-${F}`]).toMatchObject({ type: 'nomination' });
    expect(out.landListings[`ll-${F}`]).toMatchObject({ landRecordNo: 'KH-9' });
    expect(out.landInterests[`lg-${F}`]).toMatchObject({ contact: { ownerPhone: PHONE } });
    expect(out.landInterests[`ls-${F}`]).toMatchObject({ myContact: { phone: PHONE } });
    expect(out.account).toMatchObject({ role: 'farmer' });

    const counts = await eraseFarmer(fs, cfg, F);
    expect(counts).toMatchObject({ policies: 1, dataRequests: 1, landListings: 1, landInterests: 2, listings: 1, orderContacts: 2, plots: 1, cropPlans: 1, consents: 1, serviceRequests: 1, bookings: 1, farmer: 1 });
    for (const p of [`farmers/${F}`, `farmers/${F}/plots/p1`, `farmers/${F}/cropPlans/c1`, `serviceRequests/sr-${F}`, `bookings/bk-${F}`, `setupProjects/sp-${F}`, `partners/${U}`, `phoneIndex/${PHONE}`, `emailIndex/${U}@example.test`, `users/${U}`, `home/${F}`, `listings/l-${F}`, `orders/os-${F}/private/contact`, `orders/ob-${F}/private/buyer`, `farmers/${F}/policies/pol1`, `dataRequests/dr-${F}`, `landListings/ll-${F}`, `landInterests/lg-${F}`, `landInterests/lg-${F}/private/contact`, `landInterests/ls-${F}/private/interested`]) {
      expect(await fs.get(p), p).toBeNull();
    }
    // The orders stay for the other party, with no names or phones on them.
    expect(await fs.get(`orders/os-${F}`)).not.toBeNull();
    expect(await fs.get(`landInterests/ls-${F}`)).not.toBeNull();
  });
});
