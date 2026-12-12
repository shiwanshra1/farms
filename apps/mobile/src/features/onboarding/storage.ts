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

/** Remembers on this device that this user's farmer profile (F04) exists. */
export async function markProfiled(uid: string): Promise<void> {
  await AsyncStorage.setItem(PROFILE(uid), '1');
}

export async function isMarkedProfiled(uid: string): Promise<boolean> {
  return (await AsyncStorage.getItem(PROFILE(uid))) === '1';
}
