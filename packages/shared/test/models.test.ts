import { describe, expect, it } from 'vitest';
import {
  cropPlan,
  farmer,
  farmLog,
  newServiceRequest,
  path,
  plot,
  plotGeometry,
  recommendation,
  serviceRequest,
} from '../src';

const now = new Date('2027-01-01T00:00:00Z');
const meta = { createdAt: now, updatedAt: now, schemaVersion: 1 };

describe('farmer', () => {
  const f = {
    farmerId: 'f1',
    authUid: 'u1',
    name: 'Ram',
    language: 'hi',
    channels: ['app'],
    stateId: 'UP',
    districtId: '182',
    villageName: 'Rasra',
    hasSmartphone: true,
    isAdultConfirmed: true,
    createdBy: { uid: 'u1', role: 'farmer' },
    ...meta,
  };
  it('accepts a valid farmer', () => {
    expect(farmer.safeParse(f).success).toBe(true);
  });
  it('rejects under-18, bad phones and unknown channels', () => {
    expect(farmer.safeParse({ ...f, isAdultConfirmed: false }).success).toBe(false);
    expect(farmer.safeParse({ ...f, phone: '9876543210' }).success).toBe(false);
    expect(farmer.safeParse({ ...f, channels: ['sms'] }).success).toBe(false);
  });
});

describe('plot', () => {
  it('accepts a plot built from plotGeometry', () => {
    const boundary = [
      { lat: 25.758, lng: 84.148 },
      { lat: 25.758, lng: 84.1492 },
      { lat: 25.759, lng: 84.1492 },
      { lat: 25.759, lng: 84.148 },
    ];
    const p = {
      name: 'North field',
      boundary,
      ...plotGeometry(boundary, 'UP'),
      stateId: 'UP',
      districtId: '182',
      agroRegionId: 'mid-gangetic',
      soilType: 'alluvial',
      soilSource: 'guess',
      waterSources: ['tubewell'],
      ...meta,
    };
    expect(plot.safeParse(p).success).toBe(true);
    expect(plot.safeParse({ ...p, waterSources: [] }).success).toBe(false);
  });
});

describe('crop plans and logs', () => {
  it('validates a crop plan', () => {
    const c = {
      plotId: 'p1',
      cropId: 'wheat',
      variantId: 'wheat-up',
      contentVersion: '1',
      sowDate: '2027-11-15',
      areaAcres: 1.2,
      status: 'active',
      ...meta,
    };
    expect(cropPlan.safeParse(c).success).toBe(true);
    expect(cropPlan.safeParse({ ...c, sowDate: '15-11-2027' }).success).toBe(false);
  });
  it('requires a task key on task_done logs', () => {
    const l = {
      kind: 'task_done',
      planId: 'c1',
      plotId: 'p1',
      taskKey: 'weed1',
      date: '2027-12-06',
      ...meta,
    };
    expect(farmLog.safeParse(l).success).toBe(true);
    expect(farmLog.safeParse({ ...l, taskKey: undefined }).success).toBe(false);
  });
});

describe('recommendation', () => {
  it('lets a farmer request a plan with no ranking yet', () => {
    const r = recommendation.parse({
      farmerId: 'f1',
      plotId: 'p1',
      targetSowDate: '2027-06-20',
      status: 'requested',
      ...meta,
    });
    expect(r.ranked).toEqual([]);
  });
});

describe('service requests', () => {
  const r = {
    farmerId: 'f1',
    type: 'labour',
    location: { lat: 25.75841, lng: 84.14872, accuracyM: 8 },
    flexible: true,
    quantity: { hours: 6, workers: 3 },
    callPhone: '+919876543210',
    status: 'sent',
    emailStatus: 'pending',
    emailAttempts: 0,
    ...meta,
  };
  it('accepts a new request', () => {
    expect(newServiceRequest.safeParse(r).success).toBe(true);
  });
  it('limits details to 500 characters and needs an E.164 phone', () => {
    expect(serviceRequest.safeParse({ ...r, details: 'x'.repeat(500) }).success).toBe(true);
    expect(serviceRequest.safeParse({ ...r, details: 'x'.repeat(501) }).success).toBe(false);
    expect(serviceRequest.safeParse({ ...r, callPhone: '09876543210' }).success).toBe(false);
  });
  it('does not let a farmer create a request in another state', () => {
    expect(newServiceRequest.safeParse({ ...r, status: 'done' }).success).toBe(false);
    expect(newServiceRequest.safeParse({ ...r, emailStatus: 'sent' }).success).toBe(false);
  });
});

describe('paths', () => {
  it('builds Phase 1 paths', () => {
    expect(path.plot('f1', 'p1')).toBe('farmers/f1/plots/p1');
    expect(path.emailIndex(' Ram@Example.com ')).toBe('emailIndex/ram@example.com');
    expect(path.serviceRequest('r1')).toBe('serviceRequests/r1');
  });
});
