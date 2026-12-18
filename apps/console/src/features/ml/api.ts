'use client';

import {
  adminMlRes,
  type AdminMlRes,
  type MlActiveReq,
  type SeasonOutlook,
} from '@anvaddya/shared';
import { apiBase, apiFetch } from '@/lib/api';

/** K1: GET /v1/admin/ml (3 KV reads, 5 D1 queries, 0 Firestore reads). Null without an API. */
export async function fetchMl(): Promise<AdminMlRes | null> {
  if (!apiBase()) return null;
  return adminMlRes.parse(await (await apiFetch('/v1/admin/ml')).json());
}

/** Admin: make a trained version live, or null for the baseline. Audited by the Worker. */
export async function setActiveModel(req: MlActiveReq): Promise<void> {
  await apiFetch('/v1/admin/ml/active', { method: 'POST', body: JSON.stringify(req) });
}

/** Admin: the seasonal outlook entry (C13), or null to remove it. Audited by the Worker. */
export async function saveOutlook(outlook: SeasonOutlook | null): Promise<void> {
  await apiFetch('/v1/admin/ml/outlook', { method: 'PUT', body: JSON.stringify({ outlook }) });
}
