import AsyncStorage from '@react-native-async-storage/async-storage';
import { getIdToken, type User } from '@react-native-firebase/auth';
import { waStartRes, waStatusRes, type WaStartRes, type WaStatusRes } from '@anvaddya/shared';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const DEVICE_KEY = 'anvaddya.deviceId';

/** How often the app asks whether the farmer's WhatsApp message has arrived. */
export const WA_POLL_MS = 2000;

export type WaMode = 'login' | 'link';
export type WaError = 'tooMany' | 'failed';

export class WaStartError extends Error {
  constructor(readonly reason: WaError) {
    super(reason);
  }
}

/** A random id kept on this phone; the API rate-limits per device (only a hash reaches KV). */
export async function deviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem(DEVICE_KEY);
  if (saved) return saved;
  const id = Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  await AsyncStorage.setItem(DEVICE_KEY, id);
  return id;
}

/** POST /v1/auth/wa/start (login) or /v1/auth/wa/link/start (signed-in user adds WhatsApp). */
export async function startWa(mode: WaMode, user?: User): Promise<WaStartRes> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (mode === 'link') {
    if (!user) throw new WaStartError('failed');
    headers.authorization = `Bearer ${await getIdToken(user)}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API}/v1/auth/wa/${mode === 'link' ? 'link/start' : 'start'}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ deviceId: await deviceId() }),
    });
  } catch {
    throw new WaStartError('failed');
  }
  if (res.status === 429) throw new WaStartError('tooMany');
  if (!res.ok) throw new WaStartError('failed');
  const session = waStartRes.parse(await res.json());
  return { ...session, expiresAt: toLocalClock(session.expiresAt, res.headers?.get('date') ?? null, Date.now()) };
}

/**
 * Many phones' clocks are minutes off. The server's Date header gives the offset, so the countdown
 * shows the real 10 minutes. Without a usable header the server's time is kept as it is.
 */
export function toLocalClock(expiresAt: string, serverDate: string | null, now: number): string {
  const server = serverDate ? Date.parse(serverDate) : NaN;
  if (Number.isNaN(server)) return expiresAt;
  return new Date(Date.parse(expiresAt) - (server - now)).toISOString();
}

/** GET /v1/auth/wa/status. A network blip counts as still pending. */
export async function waStatus(sid: string): Promise<WaStatusRes> {
  try {
    const res = await fetch(`${API}/v1/auth/wa/status?sid=${encodeURIComponent(sid)}`);
    if (res.status !== 200 && res.status !== 409) return { status: 'pending' };
    return waStatusRes.parse(await res.json());
  } catch {
    return { status: 'pending' };
  }
}

/** Seconds left on a session, never below 0. */
export function secondsLeft(expiresAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
}

/**
 * Founder decision 13 Dec: WhatsApp login is parked; Google is the only sign-in for now. Set
 * EXPO_PUBLIC_WHATSAPP_LOGIN=1 to show the WhatsApp sign-in and link buttons again.
 */
export const whatsappLoginOn = (): boolean => process.env.EXPO_PUBLIC_WHATSAPP_LOGIN === '1';
