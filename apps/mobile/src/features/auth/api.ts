import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import {
  GoogleAuthProvider,
  getIdToken,
  getIdTokenResult,
  linkWithCredential,
  signInWithCredential,
  signInWithCustomToken,
  signOut as fbSignOut,
  type User,
} from '@react-native-firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from '@react-native-firebase/firestore';
import {
  bootstrapRes,
  consentRecord,
  needsConsent,
  path,
  type BootstrapRes,
  type LanguageCode,
  type SignUpAs,
} from '@anvaddya/shared';
import { auth, firestore, usingEmulators } from '@/lib/firebase';
import { consentDoc, NOTICE_VERSION, type PendingConsent } from '@/features/onboarding/consent';
import { loadSignUpAs, saveMyRoles } from '@/features/onboarding/storage';
import { en } from '@/i18n/en';
import { resetWidget } from '@/features/widget/publish';
import { settle } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

/**
 * Until Google sign-in is set up in the Firebase console, dev builds on the emulators sign in as a
 * fixed test Google account (the Auth emulator accepts an unsigned Google token).
 */
export const usesDevGoogleAccount = usingEmulators && !WEB_CLIENT_ID;

export type SignInError = 'cancelled' | 'noPlayServices' | 'failed' | 'staffAccount' | 'inUse';

export class SignInFailure extends Error {
  constructor(readonly reason: SignInError) {
    super(reason);
  }
}

async function googleCredential() {
  if (usesDevGoogleAccount) {
    return GoogleAuthProvider.credential(
      JSON.stringify({
        sub: 'dev-farmer-1',
        email: 'farmer.dev@demo.anvaddya.test',
        email_verified: true,
        name: 'Dev Farmer',
      }),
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
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE)
      throw new SignInFailure('noPlayServices');
    if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED)
      throw new SignInFailure('cancelled');
    throw new SignInFailure('failed');
  }
}

/** POST /v1/auth/bootstrap: users doc, role and farmerId claims (B2). */
export async function bootstrap(user: User, language: LanguageCode): Promise<BootstrapRes> {
  const token = await getIdToken(user);
  const signUpAs = await loadSignUpAs();
  const res = await fetch(`${API}/v1/auth/bootstrap`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    // 0.3.1: a new login chooses its roles after consent (askRoles). A choice made before sign-in on
    // 0.3.0 still counts for a brand-new login (the Worker ignores it otherwise).
    body: JSON.stringify({ language, askRoles: true, ...(signUpAs ? { as: signUpAs } : {}) }),
  });
  if (!res.ok) throw new SignInFailure('failed');
  const out = bootstrapRes.parse(await res.json());
  if (out.roles.length) await saveMyRoles(user.uid, out.roles);
  // Claims reach Firestore rules only in a fresh ID token. Refresh even when this call reports no
  // change: another bootstrap (the start-up gate) may have set them a moment earlier.
  if (out.claimsChanged || (out.farmerId && (await currentFarmerId(user)) !== out.farmerId))
    await getIdToken(user, true);
  return out;
}

/**
 * 0.3.1 POST /v1/auth/roles: join roles (farmer, buyer, worker) and use `active` now. Refreshes the
 * token so the new role reaches the rules and the gate at once. 1 call.
 */
export async function chooseRoles(
  user: User,
  add: SignUpAs[],
  active: SignUpAs,
): Promise<BootstrapRes> {
  const token = await getIdToken(user);
  const res = await fetch(`${API}/v1/auth/roles`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ add, active }),
  });
  if (!res.ok) throw new Error(`roles ${res.status}`);
  const out = bootstrapRes.parse(await res.json());
  await saveMyRoles(user.uid, out.roles);
  await getIdToken(user, true);
  return out;
}

/** Writes the consent record (1 write; queued offline). Rules allow it once the farmerId claim is on the token. */
export async function writeConsent(farmerId: string, pending: PendingConsent): Promise<void> {
  const doc = consentDoc(pending, new Date());
  await settle(
    addDoc(collection(firestore(), path.consents(farmerId)), {
      ...doc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
}

/** Has this farmer agreed to the current notice? 1 read (newest consent only). */
export async function hasCurrentConsent(farmerId: string): Promise<boolean> {
  const snap = await getDocs(
    query(collection(firestore(), path.consents(farmerId)), orderBy('at', 'desc'), limit(1)),
  );
  const latest = snap.docs[0]?.data();
  const parsed = latest ? consentRecord.safeParse(latest) : null;
  return !needsConsent(parsed?.success ? parsed.data : null, NOTICE_VERSION);
}

/** The farmerId claim on the current token, if any. */
export async function currentFarmerId(user: User): Promise<string | null> {
  const { claims } = await getIdTokenResult(user);
  return typeof claims.farmerId === 'string' ? claims.farmerId : null;
}

/** A39: the role on this login's token (no read), or null. */
export async function loginRole(user: User): Promise<string | null> {
  const { claims } = await getIdTokenResult(user);
  return typeof claims.role === 'string' ? claims.role : null;
}

/** A36: the zones of a field agent's login, or null for anyone else (token claims, no read). */
export async function agentZones(user: User): Promise<string[] | null> {
  const { claims } = await getIdTokenResult(user);
  return claims.role === 'agent'
    ? Array.isArray(claims.zones)
      ? claims.zones.filter((z): z is string => typeof z === 'string')
      : []
    : null;
}

/**
 * A login with no farm: a field agent (A36), a buyer or a farm worker (A39) uses the app; other
 * team logins use the console.
 */
async function noFarm(boot: { role: string; roles: readonly string[] }): Promise<null> {
  // 0.3.1: a new login has no farm until it chooses farmer (the role screen comes next).
  if (boot.roles.length === 0 && boot.role === 'farmer') return null;
  if (boot.role === 'agent' || boot.role === 'buyer' || boot.role === 'partner') return null;
  await signOut();
  throw new SignInFailure('staffAccount');
}

/** F03 Continue with Google → Firebase → bootstrap. Returns the farmerId (null for a field agent). */
export async function signInWithGoogle(
  language: LanguageCode,
): Promise<{ uid: string; farmerId: string | null }> {
  const cred = await googleCredential();
  let user: User;
  try {
    user = (await signInWithCredential(auth(), cred)).user;
  } catch {
    throw new SignInFailure('failed');
  }
  const boot = await bootstrap(user, language);
  return { uid: user.uid, farmerId: boot.farmerId ?? (await noFarm(boot)) };
}

/** F03 Verify on WhatsApp, last leg: custom token → Firebase → bootstrap. Returns the farmerId (null for a field agent). */
export async function signInWithWhatsapp(
  customToken: string,
  language: LanguageCode,
): Promise<{ uid: string; farmerId: string | null }> {
  let user: User;
  try {
    user = (await signInWithCustomToken(auth(), customToken)).user;
  } catch {
    throw new SignInFailure('failed');
  }
  const boot = await bootstrap(user, language);
  return { uid: user.uid, farmerId: boot.farmerId ?? (await noFarm(boot)) };
}

/**
 * F36 Link WhatsApp, last leg: the API attached the phone to this uid and returned a token for the
 * same uid. Signing in with it lets bootstrap record 'whatsapp' among the user's providers.
 */
export async function finishWhatsappLink(
  customToken: string,
  language: LanguageCode,
): Promise<void> {
  const before = auth().currentUser?.uid;
  const user = (await signInWithCustomToken(auth(), customToken)).user;
  if (before && user.uid !== before) throw new SignInFailure('failed');
  await bootstrap(user, language);
}

/** F36 Link Google: adds the Google credential to this uid (a WhatsApp user). One account stays. */
export async function linkGoogle(user: User, language: LanguageCode): Promise<void> {
  const cred = await googleCredential();
  try {
    await linkWithCredential(user, cred);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use')
      throw new SignInFailure('inUse');
    if (code === 'auth/provider-already-linked') return;
    throw new SignInFailure('failed');
  }
  await getIdToken(user, true);
  await bootstrap(user, language);
}

/** Which logins this user has: Google from the Firebase user, WhatsApp from users/{uid} (1 read; cache when offline). */
export async function linkedLogins(user: User): Promise<{ google: boolean; whatsapp: boolean }> {
  const google = user.providerData.some((p) => p.providerId === 'google.com');
  let providers: string[] = [];
  try {
    const ref = doc(firestore(), path.user(user.uid));
    const snap = await getDoc(ref);
    const raw = snap.data() as { providers?: unknown } | undefined;
    providers = Array.isArray(raw?.providers)
      ? raw.providers.filter((p): p is string => typeof p === 'string')
      : [];
  } catch {
    // Offline with nothing cached: fall back to what the uid says.
  }
  return {
    google: google || providers.includes('google'),
    whatsapp: providers.includes('whatsapp') || user.uid.startsWith('wa_'),
  };
}

export async function signOut(): Promise<void> {
  // The home-screen widget's on-phone snapshot (crop names, health) goes with the session.
  await resetWidget(en.widget.empty);
  if (!usesDevGoogleAccount) await GoogleSignin.signOut().catch(() => null);
  await fbSignOut(auth());
}

/**
 * A28: the partners/{id} this login is, from the token's claims (staff set role `partner` and
 * `partnerId` on verification). `refresh` re-reads the token once, for a just-verified partner.
 */
export async function currentPartnerId(user: User, refresh = false): Promise<string | null> {
  const { claims } = await getIdTokenResult(user, refresh);
  return claims.role === 'partner' && typeof claims.partnerId === 'string'
    ? claims.partnerId
    : null;
}
