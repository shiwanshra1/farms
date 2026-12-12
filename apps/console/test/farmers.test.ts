import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { consentRecord, farmer, phoneIndex } from '@anvaddya/shared';
import { buildFarmerWriteBundle, parseAndValidateFarmersCsv } from '../src/features/farmers/csv';
import {
  demoGetFarmer360,
  demoGetPhoneIndex,
  demoInsertBatch,
  demoListFarmers,
  demoUpdateServiceRequestStatus,
} from '../src/features/farmers/demoStore';

const demoCsvPath = existsSync('../../packages/content/demo/farmers-demo.csv')
  ? '../../packages/content/demo/farmers-demo.csv'
  : 'packages/content/demo/farmers-demo.csv';

const actor = { uid: 'staff_1', role: 'admin' as const };

describe('C4 farmer creation and CSV import', () => {
  it('builds schema-valid farmer, agent_verbal consent, and phoneIndex records', () => {
    const res = buildFarmerWriteBundle(
      {
        name: 'Kisan Test',
        phone: '09876543210',
        language: 'hi',
        stateId: 'UP',
        districtId: 'up-ballia',
        villageName: 'Bansdih',
        hasSmartphone: false,
        channels: ['voice'],
        isAdultConfirmed: true,
        consentNote: 'Verbal consent witnessed in village',
        whatsappAlerts: false,
      },
      actor,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(farmer.parse(res.data.farmerDoc).phone).toBe('+919876543210');
    const cns = consentRecord.parse(res.data.consentDoc);
    expect(cns.method).toBe('agent_verbal');
    expect(cns.purposes).toEqual(['core']);
    expect(phoneIndex.parse(res.data.phoneIndexDoc).farmerId).toBe(res.data.farmerId);
  });

  it('rejects under-18 farmers and invalid mobile numbers', () => {
    const res = buildFarmerWriteBundle(
      {
        name: 'Minor Test',
        phone: '12345',
        language: 'hi',
        stateId: 'UP',
        districtId: 'up-ballia',
        villageName: 'Bansdih',
        hasSmartphone: true,
        channels: ['app'],
        isAdultConfirmed: false,
        consentNote: '',
        whatsappAlerts: false,
      },
      actor,
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('validates the 20-row launch demo CSV and imports farmers + phoneIndex entries', () => {
    const csvText = readFileSync(demoCsvPath, 'utf8');
    const report = parseAndValidateFarmersCsv(csvText, actor);

    expect(report.totalRows).toBe(20);
    expect(report.validCount).toBe(20);
    expect(report.invalidCount).toBe(0);

    const prepared = report.rows.map((r) => r.prepared!);
    const count = demoInsertBatch(prepared);
    expect(count).toBe(20);

    const phoneIdx = demoGetPhoneIndex();
    expect(phoneIdx.get('+919000000001')).toBeDefined();
    expect(phoneIdx.get('+919000000020')).toBeDefined();
  });

  it('flags duplicate phones and invalid rows in CSV validation reports', () => {
    const badCsv = [
      'name,phone,language,stateId,districtId,villageName,hasSmartphone,channels,isAdultConfirmed,consentMethod,consentNote,whatsappAlerts',
      'Row Two,+919111111111,hi,UP,up-ballia,Reoti,true,app,true,agent_verbal,Witnessed,false',
      'Row Three,+919111111111,hi,UP,up-ballia,Reoti,true,app,true,agent_verbal,Witnessed,false',
      'Row Four,+919222222222,hi,XX,up-ballia,Reoti,true,app,false,app,,false',
    ].join('\n');

    const report = parseAndValidateFarmersCsv(badCsv, actor);
    expect(report.totalRows).toBe(3);
    expect(report.validCount).toBe(1);
    expect(report.invalidCount).toBe(2);
    expect(report.rows[1]!.errors.some((e) => e.includes('Duplicate phone'))).toBe(true);
    expect(report.rows[2]!.errors.some((e) => e.includes('agent_verbal'))).toBe(true);
  });

  it('filters demo farmers and updates serviceRequest status on Farmer 360', () => {
    const filtered = demoListFarmers(
      {
        stateId: 'MH',
        districtId: 'mh-nagpur',
        village: 'Katol',
        lastActive: 'all',
        zoneId: 'all',
        search: '',
      },
      0,
      25,
    );
    expect(filtered.items.some((f) => f.id === 'demo_nagpur_1')).toBe(true);

    const ok = demoUpdateServiceRequestStatus('demo_ballia_1', 'sr_demo_ballia_1', 'in_progress');
    expect(ok).toBe(true);
    expect(demoGetFarmer360('demo_ballia_1')?.serviceRequests[0]?.status).toBe('in_progress');
  });
});
