import { getIdToken, type User } from '@react-native-firebase/auth';
import { addDoc, collection, deleteField, doc, getDoc, getDocFromCache, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from '@react-native-firebase/firestore';
import { addDays, col, consentRecord, DATA_REQUEST_DUE_DAYS, languageCode, NOMINEE_RELATIONS, OPTIONAL_PURPOSES, path, UPI_ID_RE, type LanguageCode, type Purpose } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { consentDoc, draftConsent } from '@/features/onboarding/consent';
import { settle } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';
export type NomineeRelation = (typeof NOMINEE_RELATIONS)[number];

export interface MyDetails {
  name: string;
  villageName: string;
  districtId: string | null;
  stateId: string | null;
  language: LanguageCode | null;
  phone: string | null;
  email: string | null;
  channels: string[];
}

const str = (x: unknown) => (typeof x === 'string' ? x : null);

/** F36/F37: the farmer profile (1 read). U3: `cacheFirst` reads the phone's copy first (usually 0 reads). */
export async function loadDetails(farmerId: string, opts: { cacheFirst?: boolean } = {}): Promise<MyDetails> {
  const ref = doc(firestore(), path.farmer(farmerId));
  let snap = opts.cacheFirst ? await getDocFromCache(ref).catch(() => null) : null;
  if (!snap?.exists()) snap = await getDoc(ref);
  const v = (snap.data() ?? {}) as Record<string, unknown>;
  const lang = languageCode.safeParse(v.language);
  return {
    name: str(v.name) ?? '',
    villageName: str(v.villageName) ?? '',
    districtId: str(v.districtId),
    stateId: str(v.stateId),
    language: lang.success ? lang.data : null,
    phone: str(v.phone),
    email: str(v.email),
    channels: Array.isArray(v.channels) ? v.channels.filter((c): c is string => typeof c === 'string') : [],
  };
}

/** "Correct my data" = edit the profile directly (PRD §6.6). 1 write. */
export interface PlaceChange {
  stateId: string;
  districtId: string;
  villageId?: string;
  subDistrictLgd?: string;
}

/** U6: `place` is set when the farmer picked the village in the place search. */
export async function saveDetails(farmerId: string, d: { name: string; villageName: string; language: LanguageCode; place?: PlaceChange }): Promise<void> {
  await settle(
    updateDoc(doc(firestore(), path.farmer(farmerId)), {
      name: d.name.trim(),
      villageName: d.villageName.trim(),
      language: d.language,
      ...(d.place
        ? {
            stateId: d.place.stateId,
            districtId: d.place.districtId,
            villageId: d.place.villageId ?? deleteField(),
            subDistrictLgd: d.place.subDistrictLgd ?? deleteField(),
          }
        : {}),
      updatedAt: serverTimestamp(),
    }),
  );
}

/** The purposes in the newest consent record (1 read). */
export async function currentPurposes(farmerId: string): Promise<Purpose[]> {
  const snap = await getDocs(query(collection(firestore(), path.consents(farmerId)), orderBy('at', 'desc'), limit(1)));
  const parsed = consentRecord.safeParse(snap.docs[0]?.data());
  return parsed.success ? parsed.data.purposes : ['core'];
}

/**
 * F37 consent switches: a new consent record with the purposes now on (records are append-only;
 * switching one off withdraws it). WhatsApp alerts also add or remove the `whatsapp` channel.
 * 1 write, +1 when the channel changes.
 */
export async function setPurposes(farmerId: string, optionalOn: Purpose[], lang: LanguageCode, channels: string[]): Promise<string[]> {
  const rec = consentDoc(draftConsent(optionalOn, lang, new Date()), new Date());
  await settle(addDoc(collection(firestore(), path.consents(farmerId)), { ...rec, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  const wantWa = optionalOn.includes('whatsapp_alerts');
  const next = wantWa ? [...new Set([...channels, 'whatsapp'])] : channels.filter((c) => c !== 'whatsapp');
  if (next.length !== channels.length) {
    await settle(updateDoc(doc(firestore(), path.farmer(farmerId)), { channels: next, updatedAt: serverTimestamp() }));
  }
  return next;
}

export const OPTIONAL = OPTIONAL_PURPOSES;

/** Features this user asked to hear about (users/{uid}.notifyMe, 1 read). */
export async function loadNotifyMe(user: User): Promise<string[]> {
  const v = (await getDoc(doc(firestore(), path.user(user.uid)))).data() as { notifyMe?: unknown } | undefined;
  return Array.isArray(v?.notifyMe) ? v.notifyMe.filter((f): f is string => typeof f === 'string') : [];
}

/** POST /v1/auth/notify-me (the app cannot write users/{uid}). */
export async function setNotifyMe(feature: string, on: boolean): Promise<void> {
  const user = auth().currentUser;
  if (!user) throw new Error('signed out');
  const res = await fetch(`${API}/v1/auth/notify-me`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await getIdToken(user)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ feature, on }),
  });
  if (!res.ok) throw new Error(`notify-me ${res.status}`);
}

/** U10 Farm records (decision D7): optional, core purpose; no bank account numbers. */
export interface FarmRecords {
  kisanId: string;
  kccHolder: boolean | null;
  pmKisan: boolean | null;
  upiId: string;
  nomineeName: string;
  nomineePhone: string;
  /** A35: '' until chosen. */
  nomineeRelation: NomineeRelation | '';
}

export function recordsOf(v: Record<string, unknown>): FarmRecords {
  return {
    kisanId: str(v.kisanId) ?? '',
    kccHolder: typeof v.kccHolder === 'boolean' ? v.kccHolder : null,
    pmKisan: typeof v.pmKisan === 'boolean' ? v.pmKisan : null,
    upiId: str(v.upiId) ?? '',
    nomineeName: str(v.nomineeName) ?? '',
    nomineePhone: str(v.nomineePhone) ?? '',
    nomineeRelation: (NOMINEE_RELATIONS as readonly string[]).includes(str(v.nomineeRelation) ?? '') ? (v.nomineeRelation as NomineeRelation) : '',
  };
}

/** Cache first (usually 0 reads; the profile doc is already on the phone). */
export async function loadRecords(farmerId: string): Promise<FarmRecords> {
  const ref = doc(firestore(), path.farmer(farmerId));
  let snap = await getDocFromCache(ref).catch(() => null);
  if (!snap?.exists()) snap = await getDoc(ref);
  return recordsOf((snap.data() ?? {}) as Record<string, unknown>);
}

/** The update for Farm records: empty boxes remove the field. Pure, for tests. */
export function recordsPatch(r: FarmRecords, toE164: (s: string) => string | null): Record<string, unknown> | 'badUpi' | 'badKisanId' | 'badNomineePhone' {
  const kisanId = r.kisanId.trim();
  const upi = r.upiId.trim();
  const phone = r.nomineePhone.trim();
  if (kisanId && !/^[A-Za-z0-9-]{4,32}$/.test(kisanId)) return 'badKisanId';
  if (upi && !UPI_ID_RE.test(upi)) return 'badUpi';
  const e164 = phone ? toE164(phone) : null;
  if (phone && !e164) return 'badNomineePhone';
  const or = <T,>(v: T | null | '', del: unknown) => (v === null || v === '' ? del : v);
  const gone = deleteField();
  return {
    kisanId: or(kisanId, gone),
    kccHolder: or(r.kccHolder, gone),
    pmKisan: or(r.pmKisan, gone),
    upiId: or(upi, gone),
    nomineeName: or(r.nomineeName.trim().slice(0, 80), gone),
    nomineePhone: or(e164, gone),
    nomineeRelation: or(r.nomineeRelation, gone),
  };
}

/** A35: did the farmer name a new nominee (or change who it is)? Then a nomination request is filed. Pure. */
export function nomineeChanged(before: FarmRecords | null, after: FarmRecords): boolean {
  if (!after.nomineeName.trim()) return false;
  return !before || before.nomineeName.trim() !== after.nomineeName.trim() || before.nomineePhone.replace(/\D/g, '').slice(-10) !== after.nomineePhone.replace(/\D/g, '').slice(-10) || before.nomineeRelation !== after.nomineeRelation;
}

/** A35 DPDP nomination: a `dataRequests` record (no names or phones; they stay on the farmer doc). 1 write. */
export async function fileNomination(farmerId: string, today: string): Promise<void> {
  await settle(
    addDoc(collection(firestore(), col.dataRequests), { farmerId, type: 'nomination', dueAt: addDays(today, DATA_REQUEST_DUE_DAYS), status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), schemaVersion: 1 }),
  );
}

/** 1 write. */
export async function saveRecords(farmerId: string, patch: Record<string, unknown>): Promise<void> {
  await settle(updateDoc(doc(firestore(), path.farmer(farmerId)), { ...patch, updatedAt: serverTimestamp() }));
}
