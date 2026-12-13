/** How long a screen waits for the server to confirm a write before moving on (TRD §11 offline). */
export const WRITE_WAIT_MS = 2500;

/**
 * Firestore applies a write to the phone's cache at once and sends it when online, but its promise
 * only settles when the server confirms. Screens must not wait for that offline: this resolves
 * 'synced' when confirmed within `waitMs`, else 'queued'. A later failure is swallowed here (the
 * rules reject it; nothing on screen is waiting any more) unless the caller kept `write`.
 */
export function settle(write: Promise<unknown>, waitMs = WRITE_WAIT_MS): Promise<'synced' | 'queued'> {
  write.catch(() => undefined);
  return Promise.race([
    write.then(() => 'synced' as const),
    new Promise<'queued'>((r) => setTimeout(() => r('queued'), waitMs)),
  ]);
}

/** fetch with a time limit, so a weak 2G signal does not hang a screen. */
export async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = 8000, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetchImpl(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}
