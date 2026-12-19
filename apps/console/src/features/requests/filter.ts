import { LAND_REQUEST_TYPES, type ServiceRequest, type ServiceRequestType } from '@anvaddya/shared';

/** C11: one service request as the inbox shows it. */
export type InboxRequest = ServiceRequest & { id: string };

export const REQUEST_GROUPS = ['all', 'land', 'services', 'support', 'schemes', 'insurance', 'privacy'] as const;
export type RequestGroup = (typeof REQUEST_GROUPS)[number];
export type StatusFilter = 'open' | 'all' | ServiceRequest['status'];

const PRIVACY: readonly ServiceRequestType[] = ['privacy_access', 'privacy_erasure', 'privacy_grievance'];

export function groupOf(type: ServiceRequestType): Exclude<RequestGroup, 'all'> {
  if ((LAND_REQUEST_TYPES as readonly string[]).includes(type)) return 'land';
  if (PRIVACY.includes(type)) return 'privacy';
  // K4: Contact us goes to the support inbox (C04); scheme and insurance help to their desks (C21, C22).
  if (type === 'contact' || type === 'other') return 'support';
  if (type === 'scheme_help') return 'schemes';
  if (type === 'insurance_help') return 'insurance';
  return 'services';
}

const ms = (v: unknown): number => {
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: unknown }).toMillis === 'function') {
    return (v as { toMillis: () => number }).toMillis();
  }
  if (v instanceof Date) return v.getTime();
  return 0;
};

/** Pure: filter by group and status ("open" = sent or in progress), newest first. */
export function filterRequests(items: InboxRequest[], group: RequestGroup, status: StatusFilter): InboxRequest[] {
  return items
    .filter((r) => group === 'all' || groupOf(r.type) === group)
    .filter((r) => status === 'all' || (status === 'open' ? r.status === 'sent' || r.status === 'in_progress' : r.status === status))
    .sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
}

/** Count of open requests per group, for the filter chips. */
export function openCounts(items: InboxRequest[]): Record<RequestGroup, number> {
  const open = items.filter((r) => r.status === 'sent' || r.status === 'in_progress');
  const out: Record<RequestGroup, number> = { all: open.length, land: 0, services: 0, support: 0, schemes: 0, insurance: 0, privacy: 0 };
  for (const r of open) out[groupOf(r.type)] += 1;
  return out;
}
