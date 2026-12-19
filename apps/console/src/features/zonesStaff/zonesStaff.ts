import type { Role } from '@anvaddya/shared';

export const STAFF_ROLES = ['agent', 'zone_manager', 'admin'] as const satisfies readonly Role[];
export type StaffRole = (typeof STAFF_ROLES)[number];
export interface StaffRow {
  id: string;
  role: Role;
  zones: string[];
  displayName: string;
}
export interface ZoneRow {
  id: string;
  name: string;
  districtIds: string[];
  cells: string[];
}

/** Zone id from its name: lower case, words joined by '-', ≤ 40 characters (rules check the same). */
export function zoneSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

/** A new zone, or the first problem with it. Cells come later (drawn on the plots map). */
export function buildZone(name: string, districtIds: string[], taken: string[]) {
  const n = name.trim();
  if (!n || n.length > 80) return { ok: false as const, error: 'zonesStaff.err.name' };
  if (districtIds.length < 1 || districtIds.length > 20) return { ok: false as const, error: 'zonesStaff.err.districts' };
  const id = zoneSlug(n);
  if (id.length < 2) return { ok: false as const, error: 'zonesStaff.err.name' };
  if (taken.includes(id)) return { ok: false as const, error: 'zonesStaff.err.taken' };
  return { ok: true as const, id, doc: { name: n, districtIds: [...new Set(districtIds)], cells: [] as string[], managerUids: [] as string[] } };
}

/** Body for POST /v1/admin/staff/:uid/role: agents and zone managers need a zone; admins and removed staff carry none. */
export function roleChange(role: StaffRole | 'remove', zones: string[]) {
  if (role === 'remove') return { ok: true as const, body: { role: 'farmer' as const } };
  if (role === 'admin') return { ok: true as const, body: { role } };
  if (zones.length === 0) return { ok: false as const, error: 'zonesStaff.err.zones' };
  if (zones.length > 20) return { ok: false as const, error: 'zonesStaff.err.tooMany' };
  return { ok: true as const, body: { role, zones } };
}

/** A Firebase uid as staff paste it from their no-access screen. */
export const isUid = (s: string) => /^[A-Za-z0-9_-]{6,128}$/.test(s.trim());
