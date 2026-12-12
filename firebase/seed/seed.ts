/**
 * `pnpm seed`: loads demo staff, 5 demo farmers in 2 states, their plots, consents, crop plans,
 * a recommendation and a service request into the local Firebase emulators. EMULATOR ONLY.
 *
 * Every value here is a PLACEHOLDER — founder to verify before any demo with real people.
 * Phones use the +91 90000 001xx range so they never clash with the console demo CSV (…0001–0020).
 *
 * Project: FIREBASE_PROJECT, else the default in firebase/.firebaserc, else demo-anvaddya.
 * Run `pnpm emulators` first.
 */
import { existsSync, readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  SCHEMA_VERSION,
  consentRecord,
  cropPlan,
  farmer,
  path,
  phoneIndex,
  plot,
  plotGeometry,
  recommendation,
  newServiceRequest,
  user,
  type LatLng,
  type Role,
} from '@anvaddya/shared';
import type { z } from 'zod';

const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

function projectId(): string {
  if (process.env.FIREBASE_PROJECT) return process.env.FIREBASE_PROJECT;
  const rc = new URL('../.firebaserc', import.meta.url);
  if (existsSync(rc)) {
    const parsed = JSON.parse(readFileSync(rc, 'utf8')) as { projects?: { default?: string } };
    if (parsed.projects?.default) return parsed.projects.default;
  }
  return 'demo-anvaddya';
}
const PROJECT = projectId();

const isLocal = (hostPort: string) => /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(hostPort);
if (!isLocal(FIRESTORE) || !isLocal(AUTH)) {
  throw new Error(`Refusing to seed: emulator hosts must be local (got ${FIRESTORE}, ${AUTH}).`);
}

const now = new Date().toISOString();
const meta = { createdAt: now, updatedAt: now, schemaVersion: SCHEMA_VERSION };
const NOTICE_VERSION = '2026-12'; // PLACEHOLDER — must match the published notice version.

// ---------- Auth emulator (REST; `Bearer owner` is the emulator's admin token) ----------
const authBase = `http://${AUTH}/identitytoolkit.googleapis.com/v1`;
async function authCall<T>(urlPath: string, body: unknown, admin = true): Promise<T> {
  const res = await fetch(`${authBase}${urlPath}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(admin ? { authorization: 'Bearer owner' } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Auth emulator ${urlPath}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

/** A Google-provider account (selectable in the emulator's sign-in popup) with role claims. */
async function ensureGoogleUser(email: string, name: string, claims: Record<string, unknown>): Promise<string> {
  const found = await authCall<{ users?: { localId: string }[] }>(
    `/projects/${PROJECT}/accounts:lookup`,
    { email: [email] },
  );
  const existing = found.users?.[0]?.localId;
  if (existing) {
    // Re-running the seed keeps the same uid, so users/{uid} and farmers.authUid stay valid.
    await authCall(`/projects/${PROJECT}/accounts:update`, {
      localId: existing,
      customAttributes: JSON.stringify(claims),
    });
    return existing;
  }
  // The Auth emulator accepts an unsigned JSON id_token for Google.
  const idToken = JSON.stringify({ sub: `seed-${email}`, email, email_verified: true, name });
  const signedIn = await authCall<{ localId: string }>(
    `/accounts:signInWithIdp?key=demo-api-key`,
    {
      requestUri: 'http://localhost',
      postBody: `providerId=google.com&id_token=${encodeURIComponent(idToken)}`,
      returnSecureToken: true,
      returnIdpCredential: true,
    },
    false,
  );
  await authCall(`/projects/${PROJECT}/accounts:update`, {
    localId: signedIn.localId,
    customAttributes: JSON.stringify(claims),
  });
  return signedIn.localId;
}

// ---------- demo data ----------
interface DemoFarmer {
  id: string;
  name: string;
  phone: string;
  stateId: 'UP' | 'HR';
  districtId: string;
  agroRegionId: string;
  villageName: string;
  zoneId: string;
  /** Square-ish plot: south-west corner and side in degrees. */
  plot: { sw: LatLng; dLat: number; dLng: number; soil: 'alluvial' | 'loamy' | 'sandy' };
  crop?: { cropId: string; variantId: string; sowDate: string };
  /** Also gets a Google login in the Auth emulator. */
  login?: string;
}

const UP = { stateId: 'UP', districtId: 'up-ballia', agroRegionId: 'middle-gangetic-up', zoneId: 'zone-ballia-1' } as const;
const HR = { stateId: 'HR', districtId: 'hr-karnal', agroRegionId: 'trans-gangetic-hr', zoneId: 'zone-karnal-1' } as const;

const FARMERS: DemoFarmer[] = [
  {
    id: 'demo-f1', name: 'Ram Prasad (demo)', phone: '+919000000101', ...UP, villageName: 'Bansdih',
    plot: { sw: { lat: 25.8601, lng: 84.0501 }, dLat: 0.0012, dLng: 0.0014, soil: 'alluvial' },
    crop: { cropId: 'wheat', variantId: 'wheat-placeholder', sowDate: '2026-11-20' },
    login: 'farmer1@demo.anvaddya.test',
  },
  {
    id: 'demo-f2', name: 'Sita Devi (demo)', phone: '+919000000102', ...UP, villageName: 'Rasra',
    plot: { sw: { lat: 25.8552, lng: 83.8551 }, dLat: 0.0008, dLng: 0.0009, soil: 'loamy' },
    crop: { cropId: 'mustard', variantId: 'mustard-placeholder', sowDate: '2026-10-25' },
  },
  {
    id: 'demo-f3', name: 'Mohan Yadav (demo)', phone: '+919000000103', ...UP, villageName: 'Reoti',
    plot: { sw: { lat: 25.7801, lng: 84.3901 }, dLat: 0.0015, dLng: 0.0016, soil: 'alluvial' },
  },
  {
    id: 'demo-f4', name: 'Gurpreet Singh (demo)', phone: '+919000000104', ...HR, villageName: 'Gharaunda',
    plot: { sw: { lat: 29.5401, lng: 76.9701 }, dLat: 0.0020, dLng: 0.0022, soil: 'loamy' },
    crop: { cropId: 'wheat', variantId: 'wheat-placeholder', sowDate: '2026-11-10' },
    login: 'farmer4@demo.anvaddya.test',
  },
  {
    id: 'demo-f5', name: 'Kamla Rani (demo)', phone: '+919000000105', ...HR, villageName: 'Nilokheri',
    plot: { sw: { lat: 29.8301, lng: 76.9301 }, dLat: 0.0010, dLng: 0.0011, soil: 'sandy' },
  },
];

const STAFF: { email: string; name: string; role: Role; zones?: string[] }[] = [
  { email: 'admin@demo.anvaddya.test', name: 'Demo Admin', role: 'admin' },
  { email: 'zm.ballia@demo.anvaddya.test', name: 'Demo Zone Manager Ballia', role: 'zone_manager', zones: [UP.zoneId] },
  { email: 'agent.ballia@demo.anvaddya.test', name: 'Demo Agent Ballia', role: 'agent', zones: [UP.zoneId] },
  { email: 'agent.karnal@demo.anvaddya.test', name: 'Demo Agent Karnal', role: 'agent', zones: [HR.zoneId] },
];

function square({ sw, dLat, dLng }: DemoFarmer['plot']): LatLng[] {
  return [sw, { lat: sw.lat, lng: sw.lng + dLng }, { lat: sw.lat + dLat, lng: sw.lng + dLng }, { lat: sw.lat + dLat, lng: sw.lng }];
}

/** Validate with the shared schema, so the seed never writes a shape the apps cannot read. */
function valid<S extends z.ZodType>(schema: S, value: z.input<S>, label: string): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new Error(`${label}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data;
}

async function main(): Promise<void> {
  const [host, port] = FIRESTORE.split(':');
  const env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host ?? '127.0.0.1', port: Number(port) },
  });

  const docs: [string, Record<string, unknown>][] = [];
  const staffUids: Record<string, string> = {};

  for (const s of STAFF) {
    const claims = { role: s.role, ...(s.zones ? { zones: s.zones } : {}) };
    const uid = await ensureGoogleUser(s.email, s.name, claims);
    staffUids[s.email] = uid;
    docs.push([path.user(uid), valid(user, { ...claims, displayName: s.name, providers: ['google'], ...meta }, s.email)]);
  }
  const agentFor = (zoneId: string) =>
    staffUids[zoneId === UP.zoneId ? 'agent.ballia@demo.anvaddya.test' : 'agent.karnal@demo.anvaddya.test'] ?? 'seed';

  for (const f of FARMERS) {
    const agentUid = agentFor(f.zoneId);
    let authUid: string | undefined;
    if (f.login) {
      authUid = await ensureGoogleUser(f.login, f.name, { role: 'farmer', farmerId: f.id });
      docs.push([
        path.user(authUid),
        valid(user, { role: 'farmer', farmerId: f.id, displayName: f.name, providers: ['google'], ...meta }, f.login),
      ]);
    }

    docs.push([
      path.farmer(f.id),
      valid(farmer, {
        farmerId: f.id,
        ...(authUid ? { authUid } : {}),
        name: f.name,
        phone: f.phone,
        language: 'hi',
        channels: authUid ? ['app', 'whatsapp'] : ['whatsapp'],
        stateId: f.stateId,
        districtId: f.districtId,
        villageName: f.villageName,
        zoneId: f.zoneId,
        hasSmartphone: Boolean(authUid),
        isAdultConfirmed: true,
        createdBy: { uid: agentUid, role: 'agent' },
        lastActiveAt: now,
        ...meta,
      }, f.id),
    ]);
    // Optional purposes stay off (PRD F02).
    docs.push([
      `${path.consents(f.id)}/seed-consent`,
      valid(consentRecord, {
        noticeVersion: NOTICE_VERSION,
        purposes: ['core'],
        language: 'hi',
        method: 'agent_verbal',
        at: now,
        witnessUid: agentUid,
        ...meta,
      }, `${f.id} consent`),
    ]);
    docs.push([path.phoneIndex(f.phone), valid(phoneIndex, { farmerId: f.id, ...(authUid ? { uid: authUid } : {}), ...meta }, `${f.id} phone`)]);

    const boundary = square(f.plot);
    const geo = plotGeometry(boundary, f.stateId);
    const plotId = `${f.id}-p1`;
    docs.push([
      path.plot(f.id, plotId),
      valid(plot, {
        name: 'Khet 1',
        boundary,
        ...geo,
        stateId: f.stateId,
        districtId: f.districtId,
        agroRegionId: f.agroRegionId,
        zoneId: f.zoneId,
        soilType: f.plot.soil,
        soilSource: 'guess',
        waterSources: ['tubewell'],
        ...meta,
      }, `${f.id} plot`),
    ]);

    if (f.crop) {
      docs.push([
        path.cropPlan(f.id, `${f.id}-c1`),
        valid(cropPlan, {
          plotId,
          ...f.crop,
          contentVersion: 'PLACEHOLDER',
          areaAcres: geo.areaAcres,
          status: 'active',
          ...meta,
        }, `${f.id} crop plan`),
      ]);
    } else {
      // Farmers without a crop asked for advice: one recommendation waiting for staff.
      docs.push([
        path.recommendation(`${f.id}-rec1`),
        valid(recommendation, {
          farmerId: f.id,
          plotId,
          zoneId: f.zoneId,
          targetSowDate: '2027-06-20',
          status: 'requested',
          ...meta,
        }, `${f.id} recommendation`),
      ]);
    }
  }

  // One service request from the first farmer (F25).
  const f1 = FARMERS[0]!;
  docs.push([
    path.serviceRequest('demo-sr1'),
    valid(newServiceRequest, {
      farmerId: f1.id,
      zoneId: f1.zoneId,
      type: 'labour',
      location: { lat: f1.plot.sw.lat, lng: f1.plot.sw.lng, accuracyM: 15 },
      plotId: `${f1.id}-p1`,
      districtId: f1.districtId,
      stateId: f1.stateId,
      date: '2026-12-20',
      flexible: true,
      quantity: { workers: 3 },
      details: 'PLACEHOLDER — 3 workers for wheat weeding',
      callPhone: f1.phone,
      status: 'sent',
      emailStatus: 'pending',
      emailAttempts: 0,
      ...meta,
    }, 'service request'),
  ]);

  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [p, data] of docs) await db.doc(p).set(data);
  });
  await env.cleanup();

  process.stdout.write(`Seeded ${docs.length} documents into project "${PROJECT}" (Firestore ${FIRESTORE}, Auth ${AUTH}).` + '\n');
  process.stdout.write(`Logins (Google, in the emulator sign-in popup): ${[...STAFF.map((s) => s.email), ...FARMERS.flatMap((f) => (f.login ? [f.login] : []))].join(', ')}` + '\n');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
