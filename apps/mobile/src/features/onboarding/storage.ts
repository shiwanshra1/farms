import AsyncStorage from '@react-native-async-storage/async-storage';
import { isUsable, NOTICE_VERSION, type PendingConsent } from './consent';

const PENDING = 'anvaddya.pendingConsent';
const DONE = (uid: string) => `anvaddya.consent.${uid}`;

export async function savePending(p: PendingConsent): Promise<void> {
  await AsyncStorage.setItem(PENDING, JSON.stringify(p));
}

export async function loadPending(): Promise<PendingConsent | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING);
    const parsed = raw ? (JSON.parse(raw) as PendingConsent) : null;
    return isUsable(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearPending(): Promise<void> {
  await AsyncStorage.removeItem(PENDING);
}

/** Remembers on this device that this user's consent to the current notice is stored. */
export async function markConsented(uid: string): Promise<void> {
  await AsyncStorage.setItem(DONE(uid), NOTICE_VERSION);
}

export async function isMarkedConsented(uid: string): Promise<boolean> {
  return (await AsyncStorage.getItem(DONE(uid))) === NOTICE_VERSION;
}

const PROFILE = (uid: string) => `anvaddya.profile.${uid}`;

/** Remembers on this device that this user's farmer profile (F04) exists, and its state (for land units). */
export async function markProfiled(uid: string, stateId: string): Promise<void> {
  await AsyncStorage.setItem(PROFILE(uid), stateId);
}

export async function isMarkedProfiled(uid: string): Promise<boolean> {
  return (await AsyncStorage.getItem(PROFILE(uid))) !== null;
}

/** The farmer's state as saved on this device, if known. */
export async function profileState(uid: string): Promise<string | undefined> {
  const v = await AsyncStorage.getItem(PROFILE(uid));
  return v && v !== '1' ? v : undefined;
}

const FARM = (uid: string) => `anvaddya.farmDone.${uid}`;

/** Remembers on this device that F06–F09 were answered and the plots are written (or queued). */
export async function markFarmDone(uid: string): Promise<void> {
  await AsyncStorage.setItem(FARM(uid), '1');
}

export async function isFarmDone(uid: string): Promise<boolean> {
  return (await AsyncStorage.getItem(FARM(uid))) === '1';
}

const SIGN_UP_AS = 'anvaddya.signUpAs';
export type SignUpChoice = 'farmer' | 'buyer' | 'worker';
/** A39: who this phone's next new login signs up as (chosen before sign-in). */
export async function saveSignUpAs(as: SignUpChoice): Promise<void> {
  await AsyncStorage.setItem(SIGN_UP_AS, as);
}
export async function loadSignUpAs(): Promise<SignUpChoice | null> {
  const v = await AsyncStorage.getItem(SIGN_UP_AS).catch(() => null);
  return v === 'farmer' || v === 'buyer' || v === 'worker' ? v : null;
}

const MY_ROLES = (uid: string) => `anvaddya.roles.${uid}`;
export type MyRole = 'farmer' | 'buyer' | 'partner';
/** 0.3.1: the roles this login has joined (from the Worker), kept so the gate and Me need no call. */
export async function saveMyRoles(uid: string, roles: readonly MyRole[]): Promise<void> {
  await AsyncStorage.setItem(MY_ROLES(uid), JSON.stringify(roles));
}
export async function loadMyRoles(uid: string): Promise<MyRole[] | null> {
  const v = await AsyncStorage.getItem(MY_ROLES(uid)).catch(() => null);
  if (!v) return null;
  try {
    const list = JSON.parse(v) as unknown;
    return Array.isArray(list)
      ? list.filter((r): r is MyRole => r === 'farmer' || r === 'buyer' || r === 'partner')
      : null;
  } catch {
    return null;
  }
}
