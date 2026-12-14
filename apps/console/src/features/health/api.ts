'use client';

import { adminHealthRes, type AdminHealthRes } from '@anvaddya/shared';
import { apiBase, apiFetch } from '@/lib/api';

/** C11 Data health: GET /v1/admin/health (0 Firestore reads). Null when no API is configured. */
export async function fetchHealth(): Promise<AdminHealthRes | null> {
  if (!apiBase()) return null;
  const res = await apiFetch('/v1/admin/health');
  return adminHealthRes.parse(await res.json());
}
