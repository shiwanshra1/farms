import { DATA_REQUEST_DUE_DAYS, type DATA_REQUEST_TYPES, type DataRequest } from '@anvaddya/shared';

export type RequestType = (typeof DATA_REQUEST_TYPES)[number];
export type BoardDataRequest = DataRequest & { id: string };

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/** Days left to the legal due date (negative when late); DPDP gives 90 days, we aim for 7. */
export function dueState(dueAt: string, today: string): { late: boolean; days: number } {
  const d = Math.round(day(dueAt) - day(today));
  return { late: d < 0, days: Math.abs(d) };
}

/** Due date for a request logged today. */
export function dueFor(today: string): string {
  return new Date((day(today) + DATA_REQUEST_DUE_DAYS) * 86_400_000).toISOString().slice(0, 10);
}

/** A request staff log after a call or WhatsApp message: ids, type and dates only (rules check it). */
export function buildDataRequest(farmerId: string, type: RequestType, today: string, schemaVersion: number) {
  const id = farmerId.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  return { farmerId: id, type, dueAt: dueFor(today), status: 'open' as const, schemaVersion };
}
