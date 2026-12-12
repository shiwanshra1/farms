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
