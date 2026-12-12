/**
 * One-off: make a person `admin` (B2). They must have signed in once.
 *
 *   Emulators:  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *               pnpm --filter @anvaddya/api make-admin -- --email you@example.com --project anvaddya-farms
 *   Production: GOOGLE_APPLICATION_CREDENTIALS=C:/keys/anvaddya-sa.json \
 *               pnpm --filter @anvaddya/api make-admin -- --email you@example.com
 *
 * The service-account key stays on your disk: never commit it, never paste it into a chat.
 * Afterwards the person signs out and in again (or refreshes the ID token) to get the claim.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  Firestore,
  lookupUserByEmail,
  parseServiceAccount,
  setCustomClaims,
  type FirebaseConfig,
} from '@anvaddya/server';
import { SCHEMA_VERSION, path, type User } from '@anvaddya/shared';

const { values } = parseArgs({
  options: { email: { type: 'string' }, project: { type: 'string' } },
});
if (!values.email) throw new Error('Pass --email <address of the person to make admin>');

const authEmu = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const fsEmu = process.env.FIRESTORE_EMULATOR_HOST;
const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!(authEmu && fsEmu) && !keyPath) {
  throw new Error('Set both emulator hosts, or GOOGLE_APPLICATION_CREDENTIALS to a service-account key file.');
}
const sa = authEmu && fsEmu ? undefined : parseServiceAccount(readFileSync(keyPath!, 'utf8'));
const projectId = values.project ?? process.env.FIREBASE_PROJECT_ID ?? sa?.project_id;
if (!projectId) throw new Error('Pass --project <firebase project id>');

const cfg: FirebaseConfig = {
  projectId,
  ...(sa ? { sa } : {}),
  ...(authEmu && fsEmu ? { authEmulatorHost: authEmu, firestoreEmulatorHost: fsEmu } : {}),
};

const account = await lookupUserByEmail(cfg, values.email);
if (!account) throw new Error('No account with that email. Sign in to the app or console once, then run this again.');

const claims = { role: 'admin' as const };
await setCustomClaims(cfg, account.localId, claims);

const fs = new Firestore(cfg);
const now = new Date().toISOString();
const existing = (await fs.get<User>(path.user(account.localId)))?.data;
// Admins have no farmerId or zones claim, so drop those fields from the user doc too.
const { zones: _zones, farmerId: _farmerId, ...kept } = existing ?? ({} as Partial<User>);
await fs.set(path.user(account.localId), {
  providers: ['google'],
  displayName: (account.displayName ?? '').slice(0, 80),
  createdAt: now,
  ...kept,
  role: 'admin',
  updatedAt: now,
  schemaVersion: SCHEMA_VERSION,
});

process.stdout.write(
  `Made ${account.localId} an admin in ${projectId}${authEmu ? ' (emulators)' : ''}. Sign out and in again to see it.\n`,
);
