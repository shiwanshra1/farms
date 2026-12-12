import { Firestore, type FirebaseConfig } from '@anvaddya/server';
import type { Env } from '../env';

/** Firebase access for this request: emulators in local dev, the service account in production. */
export function firebaseConfig(env: Env): FirebaseConfig {
  const sa =
    env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
      ? {
          project_id: env.FIREBASE_PROJECT_ID,
          client_email: env.FIREBASE_CLIENT_EMAIL,
          private_key: env.FIREBASE_PRIVATE_KEY.replaceAll('\\n', '\n'),
        }
      : undefined;
  return {
    projectId: env.FIREBASE_PROJECT_ID,
    ...(sa ? { sa } : {}),
    cache: env.KV,
    ...(env.FIREBASE_AUTH_EMULATOR_HOST ? { authEmulatorHost: env.FIREBASE_AUTH_EMULATOR_HOST } : {}),
    ...(env.FIRESTORE_EMULATOR_HOST ? { firestoreEmulatorHost: env.FIRESTORE_EMULATOR_HOST } : {}),
  };
}

export const firestore = (env: Env): Firestore => new Firestore(firebaseConfig(env));
