'use client';

import { getFirebaseAuth } from '@/lib/firebase';

/** The Worker base URL, or null when the console runs without one (demo mode). */
export function apiBase(): string | null {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  return base ? base.replace(/\/$/, '') : null;
}

/** Calls our Worker with the signed-in staff member's ID token. Throws on a non-2xx answer. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const base = apiBase();
  const user = getFirebaseAuth()?.currentUser;
  if (!base || !user) throw new Error('api_unavailable');
  const token = await user.getIdToken();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    throw new Error(body?.error?.code ?? `http_${res.status}`);
  }
  return res;
}
