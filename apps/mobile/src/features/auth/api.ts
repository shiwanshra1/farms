import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import {
  GoogleAuthProvider,
  getIdToken,
  getIdTokenResult,
  signInWithCredential,
  signOut as fbSignOut,
  type User,
} from '@react-native-firebase/auth';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp } from '@react-native-firebase/firestore';
import { bootstrapRes, consentRecord, needsConsent, path, type BootstrapRes, type LanguageCode } from '@anvaddya/shared';
import { auth, firestore, usingEmulators } from '@/lib/firebase';
import { consentDoc, NOTICE_VERSION, type PendingConsent } from '@/features/onboarding/consent';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

/**
 * Until Google sign-in is set up in the Firebase console, dev builds on the emulators sign in as a
 * fixed test Google account (the Auth emulator accepts an unsigned Google token).
 */
export const usesDevGoogleAccount = usingEmulators && !WEB_CLIENT_ID;

export type SignInError = 'cancelled' | 'noPlayServices' | 'failed' | 'staffAccount';

export class SignInFailure extends Error {
  constructor(readonly reason: SignInError) {
    super(reason);
  }
}

async function googleCredential() {
  if (usesDevGoogleAccount) {
    return GoogleAuthProvider.credential(
      JSON.stringify({ sub: 'dev-farmer-1', email: 'farmer.dev@demo.anvaddya.test', email_verified: true, name: 'Dev Farmer' }),
    );
  }
  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success' || !res.data.idToken) throw new SignInFailure('cancelled');
    return GoogleAuthProvider.credential(res.data.idToken);
  } catch (e) {
    if (e instanceof SignInFailure) throw e;
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new SignInFailure('noPlayServices');
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) throw new SignInFailure('cancelled');
    throw new SignInFailure('failed');
  }
}

/** POST /v1/auth/bootstrap: users doc, role and farmerId claims (B2). */
export async function bootstrap(user: User, language: LanguageCode): Promise<BootstrapRes> {
  const token = await getIdToken(user);
  const res = await fetch(`${API}/v1/auth/bootstrap`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ language }),
  });
  if (!res.ok) throw new SignInFailure('failed');
  const out = bootstrapRes.parse(await res.json());
  // Claims reach Firestore rules only in a fresh ID token. Refresh even when this call reports no
  // change: another bootstrap (the start-up gate) may have set them a moment earlier.
  if (out.claimsChanged || (out.farmerId && (await currentFarmerId(user)) !== out.farmerId)) await getIdToken(user, true);
  return out;
}

/** Writes the consent record (1 write). Rules allow it once the farmerId claim is on the token. */
export async function writeConsent(farmerId: string, pending: PendingConsent): Promise<void> {
  const doc = consentDoc(pending, new Date());
  await addDoc(collection(firestore(), path.consents(farmerId)), {
    ...doc,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/** Has this farmer agreed to the current notice? 1 read (newest consent only). */
export async function hasCurrentConsent(farmerId: string): Promise<boolean> {
  const snap = await getDocs(query(collection(firestore(), path.consents(farmerId)), orderBy('at', 'desc'), limit(1)));
  const latest = snap.docs[0]?.data();
  const parsed = latest ? consentRecord.safeParse(latest) : null;
  return !needsConsent(parsed?.success ? parsed.data : null, NOTICE_VERSION);
}

/** The farmerId claim on the current token, if any. */
export async function currentFarmerId(user: User): Promise<string | null> {
  const { claims } = await getIdTokenResult(user);
  return typeof claims.farmerId === 'string' ? claims.farmerId : null;
}

/** F03 Continue with Google → Firebase → bootstrap. Returns the farmerId. */
export async function signInWithGoogle(language: LanguageCode): Promise<{ uid: string; farmerId: string }> {
  const cred = await googleCredential();
  let user: User;
  try {
    user = (await signInWithCredential(auth(), cred)).user;
  } catch {
    throw new SignInFailure('failed');
  }
  const boot = await bootstrap(user, language);
  if (!boot.farmerId) {
    await signOut();
    throw new SignInFailure('staffAccount');
  }
  return { uid: user.uid, farmerId: boot.farmerId };
}

export async function signOut(): Promise<void> {
  if (!usesDevGoogleAccount) await GoogleSignin.signOut().catch(() => null);
  await fbSignOut(auth());
}
