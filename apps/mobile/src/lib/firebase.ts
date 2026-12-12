import { getApp } from '@react-native-firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from '@react-native-firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  type Firestore,
} from '@react-native-firebase/firestore';

/** TRD §11: offline persistence on, 50 MB cache. */
const CACHE_BYTES = 50 * 1024 * 1024;

/** The Android emulator reaches the PC's localhost at 10.0.2.2. A phone needs the PC's LAN IP. */
const EMULATOR_HOST = process.env.EXPO_PUBLIC_EMULATOR_HOST ?? '10.0.2.2';
/** Dev builds use the local emulators unless EXPO_PUBLIC_USE_EMULATORS is "0". */
export const usingEmulators = __DEV__ && process.env.EXPO_PUBLIC_USE_EMULATORS !== '0';

let db: Firestore | undefined;

/** Sets up Firestore and Auth once. Emulators must be connected before the first call. */
function init(): Firestore {
  if (db) return db;
  db = initializeFirestore(getApp(), { persistence: true, cacheSizeBytes: CACHE_BYTES });
  if (usingEmulators) {
    connectFirestoreEmulator(db, EMULATOR_HOST, 8080);
    connectAuthEmulator(getAuth(), `http://${EMULATOR_HOST}:9099`);
  }
  return db;
}

export function firestore(): Firestore {
  return init();
}

export function auth(): Auth {
  init();
  return getAuth();
}

export { EMULATOR_HOST };
