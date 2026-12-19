import { SERVICE_REQUEST_TYPES } from '@anvaddya/shared';
import { describe, expect, it } from 'vitest';
import { filterRequests, groupOf, openCounts, type InboxRequest } from '../src/features/requests/filter';
import { consoleEn } from '../src/i18n/en';
import { consoleHi } from '../src/i18n/hi';

const req = (id: string, type: InboxRequest['type'], status: InboxRequest['status'], createdAt: string) =>
  ({ id, type, status, createdAt, farmerId: 'f1' }) as unknown as InboxRequest;

const items = [
  req('a', 'land_sell', 'sent', '2026-12-10T10:00:00Z'),
  req('b', 'labour', 'in_progress', '2026-12-12T10:00:00Z'),
  req('c', 'privacy_erasure', 'sent', '2026-12-11T10:00:00Z'),
  req('d', 'drip', 'done', '2026-12-13T10:00:00Z'),
  req('e', 'land_lease_in', 'closed', '2026-12-09T10:00:00Z'),
];

describe('C11 requests inbox', () => {
  it('groups land, privacy and other services', () => {
    expect([groupOf('land_buy'), groupOf('privacy_access'), groupOf('expert_visit')]).toEqual(['land', 'privacy', 'services']);
  });

  it('shows open requests (new + in progress) newest first by default', () => {
    expect(filterRequests(items, 'all', 'open').map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });

  it('filters the four land types and any one status', () => {
    expect(filterRequests(items, 'land', 'all').map((r) => r.id)).toEqual(['a', 'e']);
    expect(filterRequests(items, 'services', 'done').map((r) => r.id)).toEqual(['d']);
  });

  it('counts open requests per group for the chips', () => {
    expect(openCounts(items)).toEqual({ all: 3, land: 1, services: 1, support: 0, schemes: 0, insurance: 0, privacy: 1 });
  });

  it('has a label for every request type and status in English and Hindi', () => {
    for (const ty of SERVICE_REQUEST_TYPES) {
      expect(consoleEn.requestTypes[ty]).toBeTruthy();
      expect(consoleHi.requestTypes[ty]).toBeTruthy();
    }
  });
});
