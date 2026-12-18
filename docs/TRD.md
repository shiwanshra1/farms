# Anvaddya Farms — Technical Requirements Document (TRD)

Version 1.1 · 12 December 2026 (phased) · Read `PRD.md` §4A first: **build Phase 1 only**. Read `PRD.md` for what to build; this file says how.

---

## 1. Hard constraints

1. **No credit card.** Every service must work on a free tier that needs no card: Firebase **Spark** plan and Cloudflare **Free** plan. Do not use Cloud Functions, Cloud Storage, Firebase Phone Auth, Google Maps, or any paid API. If a step seems to need one, stop and ask.
2. **TypeScript everywhere**, one Turborepo monorepo.
3. **Firestore free limits:** 1 GiB stored, 50,000 reads / 20,000 writes / 20,000 deletes per day. Design every screen to cost as few reads as possible (see §7.3).
4. **Cloudflare Workers free limits:** 100,000 requests/day, 10 ms CPU per invocation, 50 subrequests per invocation, 5 Cron Triggers per account.
5. **Android first** (Expo dev build). Offline Firestore on Android requires `@react-native-firebase`, so the app **cannot** run in Expo Go.
6. **Personal data lives only in Firestore, region `asia-south1` (Mumbai).** KV and D1 hold short-lived or non-personal data only.

## 1A. Phase 1 subset (what was built first)

> **Phase 2 is current (18 Dec 2026):** build from `docs/PHASE_2_SPEC.md` (§16 has the data model, API, rules, cron and budget) and `docs/PHASE_2_ROADMAP.md` (the 44 steps and pilot regions). Both win over this table where they differ. New collections and fields are Zod schemas in `packages/shared/src/models/phase2.ts` (and Phase 2 fields in `farmer.ts` / `ops.ts`); ML interfaces in `packages/shared/src/ml/`; pilot regions in `packages/shared/src/pilot.ts`. Each collection gets rules and rules tests in the step that first writes it; until then the default-deny rules keep it closed.

| Area | Phase 1 | Later |
|---|---|---|
| Mobile routes | onboarding (F01–F09), Today, alert detail, weather, My Farm (plots, plan, compare, start season, add running crop, timeline, care plan), Seva = Request a service form, Mandi (prices + trend), schemes, insurance, profile + My requests, privacy (minimal), contact us, notifications, Coming soon | agent mode, logs/harvest, rotation, organic, bookings, setup, sell |
| Console pages | login, dashboard (analytics), approvals queue, farmers list + add + CSV import, farmer page (basic, incl. service requests with status) | everything else |
| Worker routes | `auth/*`, `whatsapp/webhook`, `content/bundle`, `plans/request`, `plans/:id/run`, `plans/:id/approve`, `risk/:id/approve`, `home/rebuild/:id`, `service-requests/:id/notify`, `mandi`, `mandi/trend`, `weather/:cell`, `admin/staff/:uid/role`, `health` | `content/publish`, `alerts/broadcast`, `farmers` (agent), `privacy/*` automation |
| Cron jobs | `weatherScan`, `alertSender`, `homeBuilder`, `mandiImport`, `daily` (email retries + retention checks) | — |
| Collections | farmers (+ plots, history, cropPlans, logs [task_done only], alerts, consents), home, users, phoneIndex, emailIndex, recommendations, weatherCells, riskEvents, **serviceRequests**, content | bookings, partners, rateCards, setupProjects, requests, dataRequests, tickets, zones, agentTasks |
| Content | JSON in `packages/content` (≈20 crops, care plans, stages, playbooks, risk calendars for launch districts, schemes, notices, hi/en strings), published by `pnpm content:publish` to KV | console editors |
| Languages | `hi`, `en` | others |
| Email | Resend API from the Worker | in-app workflows |

## 2. Architecture

```
            ┌────────────── login, content bundle, requests ──────────────┐
            │                                                              ▼
┌────────────────────┐      ┌──────────────────────────┐      ┌─────────────────────────────┐
│ apps/mobile (Expo) │◀────▶│ Firebase (Spark)         │◀────▶│ apps/api (Cloudflare Worker)│
│ farmer + agent     │      │ Firestore asia-south1    │      │ Hono routes + Cron Triggers │
└────────────────────┘      │ Auth (Google, custom tk) │      │ KV (sessions, bundle, token)│
┌────────────────────┐      │ FCM push                 │      │ D1 (mandi, weather, logs)   │
│ apps/console       │◀────▶│ Security rules by role   │      └──────────────┬──────────────┘
│ Next.js static     │      └──────────────────────────┘                     │
│ on Cloudflare Pages│                                   ┌─────────┬─────────┼──────────┬──────────┐
└────────────────────┘                                   ▼         ▼         ▼          ▼          ▼
                                                   Meta WhatsApp  MET Norway  data.gov.in  FCM HTTP v1  Esri tiles
                                                   Cloud API      weather     Agmarknet    (push)      (app direct)
```

- App and console read/write Firestore directly with the client SDKs, guarded by security rules.
- Everything that needs a secret or elevated rights goes through the Worker (`apps/api`): WhatsApp login and webhook, custom tokens, role claims, recommendation engine, alert drafting/sending, home-doc builder, mandi import, data export/erasure, content bundle publish.
- The Worker talks to Firebase over REST with a service account (JWT signed with `jose`, Google access token cached in KV for 55 minutes).

## 3. Pinned versions

Use these exact major/minor lines. For Expo-managed packages always install with `npx expo install <pkg>` so the SDK picks the matching version.

| Package | Version | Where |
|---|---|---|
| Node.js | 22 LTS | all |
| pnpm | 10.28 (`node-linker=hoisted` in `.npmrc`, needed by React Native) | root |
| turbo | 2.11 | root |
| typescript | 5.9.3 (pinned; do not use 7.x) | all |
| zod | 4.6 | shared |
| expo | SDK 58 (`expo@~58.1`) | mobile |
| react-native | 0.88.2 (as bundled by SDK 58) | mobile |
| react | 19.3.0 | mobile, console |
| expo-router | ~58.1 | mobile |
| expo-dev-client, expo-location, expo-localization, expo-haptics, expo-audio, expo-speech, expo-linking, expo-constants | SDK 58 versions via `expo install` | mobile |
| nativewind | 4.2.7 | mobile |
| tailwindcss | 3.4.x for mobile (NativeWind 4); 4.x for console | mobile / console |
| @react-native-firebase/app, /auth, /firestore, /messaging | 27.2 | mobile |
| @react-native-google-signin/google-signin | 17.0 | mobile |
| @maplibre/maplibre-react-native | 11.5 | mobile |
| rive-react-native | 9.8 | mobile |
| react-native-svg | 15.x (via expo install) | mobile |
| @shopify/flash-list | 2.3 | mobile |
| lucide-react-native / lucide-react | 1.91 | mobile / console |
| @tanstack/react-query | 5.108 | mobile, console |
| zustand | 5.1 | mobile, console |
| react-hook-form + @hookform/resolvers | 7.93 / 7.0 | mobile, console |
| i18next / react-i18next | 27 / 18 | mobile, console |
| date-fns | 4.4 | all |
| @turf/turf | 7.5 | shared, mobile, api |
| h3-js | 4.5 | shared, api |
| ngeohash | 0.6.4 | shared |
| next | 16.5 (`output: 'export'`) | console |
| firebase (JS SDK) | 13.5 | console |
| shadcn/ui (CLI) + @tanstack/react-table 9.3 | latest CLI | console |
| maplibre-gl + react-map-gl | 6.22 / 8.1 | console |
| hono | 5.0 | api |
| wrangler | 4.173 | api |
| @cloudflare/workers-types | matching wrangler | api |
| jose | 6.3 | api |
| drizzle-orm | 0.45 (D1) | api |
| vitest | 5.1 | all |
| @firebase/rules-unit-testing | 6.0 | firebase rules tests |
| firebase-tools | 15.39 (emulators, rules deploy) | dev |
| eas-cli | 28.3 | dev |
| @sentry/react-native / posthog-react-native | 8.39 / 5.2 | mobile |

If a pinned version fails to install, pick the nearest compatible version, record it in `docs/decisions.md`, and tell the founder.

## 4. Repository layout

A partial draft exists at `/mnt/project-files/anvaddya-farms/monorepo-draft-partial.zip` (shared Zod types, consent model, tokens, hi/en i18n, Worker kit for Firestore REST, custom tokens and WhatsApp). Reuse it.

```
anvaddya/
├─ AGENTS.md  CLAUDE.md  README.md
├─ docs/  PRD.md  TRD.md  BUILD_PLAN.md  decisions.md  runbooks/breach.md
├─ apps/
│  ├─ mobile/            Expo app (farmer + agent)
│  │  ├─ app/            expo-router routes
│  │  │  ├─ (onboarding)/language.tsx consent.tsx sign-in.tsx about.tsx mark-land.tsx soil.tsx water.tsx history.tsx alerts.tsx
│  │  │  ├─ (farmer)/(tabs)/today.tsx farm.tsx seva.tsx mandi.tsx me.tsx
│  │  │  ├─ (farmer)/alert/[id].tsx weather.tsx plot/[id].tsx plan/[plotId].tsx compare.tsx start-season.tsx add-crop.tsx
│  │  │  ├─ (farmer)/crop/[planId].tsx care/[planId].tsx log/[planId].tsx rotation/[plotId].tsx organic/…
│  │  │  ├─ (farmer)/book/[service].tsx booking/[id].tsx bookings.tsx setup/… mandi/trend.tsx sell.tsx
│  │  │  ├─ (farmer)/schemes/… insurance.tsx profile.tsx privacy.tsx help.tsx feedback/[planId].tsx inbox.tsx
│  │  │  ├─ (farmer)/coming-soon/[feature].tsx
│  │  │  └─ (agent)/(tabs)/farmers.tsx tasks.tsx me.tsx  + add-farmer.tsx walk/[farmerId].tsx visit/[farmerId].tsx request/[farmerId].tsx group.tsx
│  │  ├─ src/components/ src/features/<feature>/ src/lib/firebase.ts api.ts bundle.ts audio.ts offline.ts
│  │  ├─ assets/rive/plant.riv  assets/audio/<lang>/<key>.m4a  assets/illustrations/
│  │  ├─ app.config.ts  eas.json  tailwind.config.js  global.css
│  ├─ console/           Next.js static export
│  │  ├─ app/(auth)/login  app/(console)/dashboard approvals inbox farmers/[id] plots zones crops/[id] care/[variantId]
│  │  │     rules risk-calendars weather alerts templates bookings partners rate-cards setup/[id] mandi schemes
│  │  │     insurance privacy translations settings
│  │  ├─ components/ui (shadcn)  lib/firebase.ts api.ts
│  └─ api/               Cloudflare Worker
│     ├─ src/index.ts (Hono app + scheduled handler)
│     ├─ src/routes/ auth.ts whatsapp.ts plans.ts alerts.ts content.ts privacy.ts admin.ts
│     ├─ src/jobs/ weatherScan.ts alertSender.ts mandiImport.ts homeBuilder.ts retention.ts
│     ├─ src/engine/ recommend.ts risk.ts explain.ts
│     ├─ migrations/ (D1 SQL)   wrangler.toml
├─ packages/
│  ├─ shared/   Zod schemas + types for every collection, paths, roles, consent, geo (H3, geohash, Turf helpers), care task computation, risk math, formatting
│  ├─ server/   Firestore REST client, Google OAuth token, custom token minting, FCM v1, WhatsApp client (Worker-only)
│  ├─ tokens/   colours, type, spacing, radius; Tailwind preset used by mobile and console
│  ├─ i18n/     locale files per language + key types
│  └─ content/  seed JSON (regions, crops, variants, care templates, playbooks, schemes) + bundle builder
├─ firebase/  firestore.rules  firestore.indexes.json  firebase.json (emulators)  rules.test.ts
└─ .github/workflows/ci.yml
```

## 5. Environment variables and secrets

Never commit secrets. Provide `.env.example` files with these names.

**apps/mobile** (public, via `app.config.ts` `extra`; Firebase native config via `google-services.json` which is not secret but is git-ignored):
| Name | Purpose |
|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | Worker URL, e.g. `https://api.anvaddya.in` |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Google Sign-In web client ID for Firebase |
| `EXPO_PUBLIC_WHATSAPP_NUMBER` | Business number in E.164 without `+` for `wa.me` links |
| `EXPO_PUBLIC_ESRI_API_KEY` | ArcGIS Location Platform key for imagery tiles |
| `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_POSTHOG_KEY` | Monitoring |
| `EXPO_PUBLIC_UPI_VPA`, `EXPO_PUBLIC_UPI_PAYEE_NAME` | Business UPI ID for payment intents |

**apps/console** (public):
`NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_ESRI_API_KEY`.

**apps/api** (Wrangler secrets via `wrangler secret put`, vars in `wrangler.toml`):
| Name | Type | Purpose |
|---|---|---|
| `FIREBASE_PROJECT_ID` | var | Firestore/Auth REST |
| `FIREBASE_CLIENT_EMAIL` | secret | Service account |
| `FIREBASE_PRIVATE_KEY` | secret | Service account (PEM) |
| `FIREBASE_WEB_API_KEY` | var | Identity Toolkit calls |
| `WHATSAPP_TOKEN` | secret | Cloud API permanent token |
| `WHATSAPP_PHONE_NUMBER_ID` | var | Sender ID |
| `WHATSAPP_VERIFY_TOKEN` | secret | Webhook verification |
| `WHATSAPP_APP_SECRET` | secret | `X-Hub-Signature-256` check |
| `WHATSAPP_TEMPLATES_ENABLED` | var `false` | Feature flag for paid templates |
| `DATA_GOV_IN_API_KEY` | secret | Agmarknet |
| `MET_USER_AGENT` | var | e.g. `AnvaddyaFarms/1.0 (+https://anvaddya.in)` (MET Norway requires it) |
| `ALLOWED_ORIGINS` | var | Console origin for CORS |
| `SENTRY_DSN` | secret | Errors |
| `RESEND_API_KEY` | secret | Resend API key (founder supplies; **never** commit it or put it in the app) |
| `REQUEST_EMAIL_TO` | var | Founder's inbox for service and privacy requests |
| `REQUEST_EMAIL_FROM` | var | Verified sender, e.g. `requests@<your-domain>` (verify the domain in Resend; Resend's test sender only delivers to the account owner's address) |
| `CONSOLE_BASE_URL` | var | For links to the farmer page in emails |
Bindings: `KV` (namespace), `DB` (D1 database).

## 6. Authentication and roles

### 6.1 Google
Mobile: `@react-native-google-signin/google-signin` → `auth.GoogleAuthProvider.credential(idToken)` → `signInWithCredential`. Console: Firebase JS `signInWithPopup(GoogleAuthProvider)`.
After first sign-in the app calls `POST /v1/auth/bootstrap` so the Worker creates `users/{uid}`, writes `emailIndex`, attaches an existing farmer if the email matches, and sets claims.

### 6.2 WhatsApp reverse OTP (free)
1. `POST /v1/auth/wa/start` `{ deviceId }` → Worker creates session `{ sid, code (4 digits), expiresAt: now+10min, status: 'pending' }` in KV (TTL 600 s) and a reverse index `code→sid` → returns `{ sid, code, waLink }`.
2. App opens `waLink` (`https://wa.me/<number>?text=LOGIN%20<code>`).
3. Meta webhook `POST /v1/whatsapp/webhook` delivers the inbound message. Worker verifies `X-Hub-Signature-256` with `WHATSAPP_APP_SECRET`, parses `LOGIN <code>`, looks up the session, records `from` (E.164) and sets `status: 'verified'`. Optional free in-window reply "Verified, return to the app".
4. App polls `GET /v1/auth/wa/status?sid=` every 2 s (max 10 min). On `verified`, Worker resolves the user: `phoneIndex/{e164}` → uid, else creates an Auth user via Identity Toolkit `accounts:signUp`/`accounts:update` with `phoneNumber`, writes `phoneIndex`, attaches an agent-created farmer with that phone, and returns `{ customToken }` (RS256 JWT, `aud` = Identity Toolkit, 1 h).
5. App `signInWithCustomToken`. Session deleted.
Rate limits (KV counters): 5 starts per device per hour; 10 per phone per day.

### 6.3 Linking
- Google user adds WhatsApp: same flow with `Authorization: Bearer <idToken>`; Worker attaches the verified phone to the current uid (fails with 409 if the phone belongs to another uid).
- WhatsApp user adds Google: client `currentUser.linkWithCredential(googleCredential)`, then `POST /v1/auth/bootstrap` to update `emailIndex`.

### 6.4 Roles
Custom claims `{ role: 'farmer'|'agent'|'zone_manager'|'admin', zones?: string[], farmerId?: string }` set only by the Worker (`POST /v1/admin/staff/:uid/role`, admin only). Clients refresh the ID token after role changes. Every Worker route verifies the Firebase ID token (JWKS from `securetoken@system.gserviceaccount.com`, cached in KV) and checks the role.

## 7. Data model (Firestore)

All schemas live in `packages/shared/src/models` as Zod schemas; types are inferred. Phase 2 collections: `partners`, `rateCards`, `bookings`, `setupProjects`, `listings`, `orders` (+ `private/contact`), `buyers`, `landListings`, `landInterests`, `subscriptions`, `ledger`, `tickets`, `zones`, `agentTasks`, `farmers/{id}/policies` (PHASE_2_SPEC §16.1). Timestamps are Firestore `Timestamp`; IDs are strings. Soft delete via `deletedAt`. Every document has `createdAt`, `updatedAt`, `schemaVersion`.

### 7.1 Farmer-owned (path `farmers/{farmerId}`)

```ts
Farmer {
  farmerId: string; authUid?: string;              // empty for agent-created until verified
  name: string; phone?: E164; email?: string;
  language: LangCode; channels: ('app'|'whatsapp'|'voice')[];
  stateId: string; districtId: string; villageId?: string; villageName: string;
  zoneId?: string; hasSmartphone: boolean; isAdultConfirmed: true;
  createdBy: { uid: string; role: Role }; nomineeName?: string; nomineePhone?: E164;
  lastActiveAt?: Timestamp; deletedAt?: Timestamp;
}
plots/{plotId} {
  name: string; boundary: { lat: number; lng: number }[];   // closed ring not repeated
  centroid: { lat; lng }; h3Cell: string /* res 7 */; geohash: string /* 7 chars */;
  areaAcres: number; localUnit: 'bigha'|'killa'|'acre'|'guntha'|'katha'; areaLocal: number;
  stateId; districtId; agroRegionId: string;
  soilType: SoilType; soilSource: 'guess'|'farmer'|'test';
  waterSources: ('canal'|'tubewell'|'borewell'|'pond'|'rainfed')[]; floodProne?: boolean;
}
history/{plotId_season} { plotId; season: 'kharif'|'rabi'|'zaid'; year; cropId; yieldPerAcre?; unit; problems: string[] }
cropPlans/{planId} { plotId; cropId; variantId; contentVersion; sowDate: ISODate; areaAcres; status: 'active'|'harvested'|'abandoned'; recommendationId?; endDate? }
logs/{logId} { planId?; plotId; kind: 'task_done'|'action'|'problem'|'harvest'; taskKey?; date: ISODate; note?; yieldQtl?; priceRsPerQtl? }
alerts/{alertId} { kind: 'risk'|'task'|'status'|'broadcast'; title: I18nText; body: I18nText; audioKey?; riskEventId?; sentVia: Channel[]; sentAt; readAt?; actedAt?; action?: 'done'|'book'|'call' }
consents/{consentId} { noticeVersion: string; purposes: Purpose[]; language; method: 'app'|'whatsapp'|'agent_verbal'; at: Timestamp; witnessUid?; withdrawnAt?; withdrawnPurposes?: Purpose[] }
```

### 7.2 Shared and operational collections

```ts
home/{farmerId}           // ONE doc per farmer; written only by the Worker
  { weather: { cell; days: DaySummary[3..10]; risk: boolean }; topAlert?: AlertRef;
    crops: { planId; cropId; day; totalDays; stageKey }[]; priceNudge?: { cropId; mandi; price; changePct };
    bundleVersion: string; builtAt: Timestamp }
users/{uid}               { role; zones?: string[]; farmerId?: string; displayName; providers: ('google'|'whatsapp')[]; lastLoginAt }
phoneIndex/{e164}         { uid?: string; farmerId?: string }
emailIndex/{emailLower}   { uid }
recommendations/{id}      { farmerId; plotId; targetSowDate; ranked: { variantId; score; fit; riskPct; investmentPerAcre; returnPerAcre; careLevel; verdict; reasons: ReasonKey[] }[]; mix: { variantId; share }[]; status: 'requested'|'draft'|'approved'|'rejected'|'sent'; approvedBy?; note?; engineVersion }
weatherCells/{h3Cell}     { fetchedAt; expiresAt; days: DaySummary[] /* 10 */; flags: RiskFlag[] }
riskEvents/{id}           { threat: Threat; cells: string[]; from: ISODate; to: ISODate; severity: 1|2|3; affectedFarmerIds: string[]; draft: { title: I18nText; steps: I18nText[] }; status: 'draft'|'approved'|'sent'|'false_alarm' }
bookings/{id}             { farmerId; plotId; service: ServiceKey; date; slot; hours?; acres?; workers?; priceEstimate; status: 'requested'|'assigned'|'on_the_way'|'done'|'paid'|'cancelled'; partnerId?; paidVia?: 'upi'|'cash'; rating?; zoneId; createdBy }
partners/{id}             { name; phone; skills: ServiceKey[]; machines: string[]; zoneIds; verified: boolean; rating; jobs }
rateCards/{zoneId_service}{ zoneId; service; unit: 'hour'|'acre'|'day'|'visit'; priceRs }
setupProjects/{id}        { farmerId; plotId; type: SetupType; stage: 'survey'|'design'|'quote'|'finance'|'build'|'care'|'closed'; surveyDate?; valueRs?; notes }
  items/{itemId}          { catalogKey; qty; unitPriceRs; kind: 'item'|'labour'|'subsidy' }
  payments/{payId}        { amountRs; via: 'upi'|'cash'|'loan'; at }
requests/{id}             { farmerId; type: 'scheme'|'insurance_enrol'|'insurance_claim'|'sell'|'callback'|'plan'|'survey'; payload: Record<string, unknown>; status: 'open'|'in_progress'|'done'|'closed'; ownerUid?; zoneId }
dataRequests/{id}         { farmerId; type: 'access'|'correction'|'erasure'|'nomination'|'grievance'; receivedAt; dueAt /* +90d */; status; outcome? }
tickets/{id}              { farmerId?; channel; subject; status; messages: { from; text; at }[] }
zones/{zoneId}            { name; stateId; districtId; h3Cells: string[]; managerUid?; agentUids: string[] }
agentTasks/{id}           { agentUid; farmerId?; kind; dueDate; status }
serviceRequests/{id}      { farmerId; type: 'labour'|'equipment'|'drone'|'integrated_farm'|'hydroponics'|'drip'|'farmhouse'|'expert_visit'|'scheme_help'|'insurance_help'|'contact'|'privacy_access'|'privacy_erasure'|'privacy_grievance'|'other';
                            location: { lat; lng; accuracyM }; plotId?; districtId?; stateId?; date?: ISODate; flexible: boolean;
                            quantity?: { hours?; workers?; acres? }; details?: string /* ≤500 */; callPhone: E164; refId?: string /* scheme id */;
                            status: 'sent'|'in_progress'|'done'|'closed'; emailStatus: 'pending'|'sent'|'failed'; emailAttempts: number }
content/{version}         { publishedAt; publishedBy; notes; sha256 }
```

### 7.3 Read-budget rules (must follow)
- The Today screen reads exactly `home/{farmerId}` (1 read) plus cached data.
- Content (crops, variants, care templates, stages, playbooks, risk calendars, schemes, regions, strings) is a versioned JSON bundle served by `GET /v1/content/bundle?v=` from KV with `ETag`; the app caches it on disk and only refetches when `home.bundleVersion` changes. Zero Firestore reads for content.
- Care tasks are computed on device: `computeTasks(variant.careTemplate, plan.sowDate, forecast)` in `packages/shared`. Only completions are written (`logs`).
- Use `onSnapshot` only on: the farmer's own `home` doc, open bookings, and the notification badge. Everything else uses one-time `get` with cache-first.
- Console lists use pagination (25 per page) and aggregate counts (`count()` queries) for KPIs.
- Rough budget: farmer open ≈ 1–3 reads; console session ≈ 200–500 reads.

### 7.4 Indexes (`firebase/firestore.indexes.json`)
recommendations (status, createdAt desc); riskEvents (status, from); bookings (zoneId, status, date); requests (zoneId, status, createdAt desc); dataRequests (status, dueAt); farmers (zoneId, lastActiveAt desc); farmers (stateId, districtId, villageName); setupProjects (stage, updatedAt desc).

### 7.5 D1 tables (non-personal or pseudonymous)
`mandi_prices(date, state, district, market, commodity, variety, min, max, modal)`, `mandi_map(market, district_id)`, `weather_history(h3_cell, date, json)`, `message_log(id, direction, wa_id_hash, template, status, at)` (phone stored as salted hash), `audit_log(id, actor_uid, action, target, at, meta)`, `job_runs(job, started_at, finished_at, ok, notes)`.

### 7.6 KV keys
`wa:sess:<sid>`, `wa:code:<code>` (TTL 600 s); `google:token` (TTL 3300 s); `jwks:securetoken` (TTL 3600 s); `bundle:<version>`, `bundle:latest`; `rl:<scope>:<key>` rate-limit counters; `cursor:weatherScan`.

## 8. Security rules (outline; write full rules + tests)

- `farmers/{fid}` and subcollections: read/write if `request.auth.token.farmerId == fid` (farmer), or role `agent`/`zone_manager` and `resource.data.zoneId in request.auth.token.zones`, or role `admin`. Farmers cannot change `zoneId`, `createdBy`, `authUid`.
- `consents`: create only; no update except setting `withdrawnAt`/`withdrawnPurposes`; no delete by clients.
- `home/{fid}`: read by owner and staff; write by nobody (Worker only via service account).
- `users`, `phoneIndex`, `emailIndex`, `weatherCells`, `riskEvents`, `content`: client write denied; read by staff where needed.
- `recommendations`: farmer can create with `status: 'requested'` for own farmerId and read own; staff read/update in zone; only admin/zone_manager can set `approved`.
- `bookings`, `requests`, `dataRequests`, `tickets`: farmer creates/reads own (limited fields on update: cancel, rating); staff in zone full.
- `serviceRequests`: farmer creates for own farmerId (fields validated, `status: 'sent'`, `emailStatus: 'pending'`) and reads own; cannot update; staff read all in zone and update `status` only.
- `partners`, `rateCards`, `zones`, `agentTasks`: staff only (admin write).
- Rules tests with `@firebase/rules-unit-testing` against the emulator cover every role × collection × operation.

## 9. Worker API (Hono, all JSON, `/v1` prefix)

Auth column: `none`, `fb` (any signed-in user), `staff`, `admin`. Errors: `{ error: { code, message } }` with proper HTTP status. Validate every body with Zod from `packages/shared`.

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /auth/wa/start` | none (rate-limited) | Start WhatsApp login, returns `{sid, code, waLink}` |
| `GET /auth/wa/status?sid=` | none | `{status}` or `{status:'verified', customToken}` |
| `POST /auth/wa/link/start` | fb | Same, to link phone to current user |
| `POST /auth/bootstrap` | fb | Create/refresh `users`, indexes, attach farmer, set claims |
| `GET /whatsapp/webhook` | none | Meta verification (`hub.challenge`) |
| `POST /whatsapp/webhook` | signature | Inbound: LOGIN, HAAN, STOP, BOOK, quick-reply buttons, free text → ticket |
| `GET /content/bundle?v=` | none | Content bundle JSON (ETag, gzip) |
| `POST /content/publish` | admin | Build bundle from console-edited content, store in KV, bump version |
| `POST /plans/request` | fb | Create recommendation request for a plot |
| `POST /plans/:id/run` | staff | Run engine → draft |
| `POST /plans/:id/approve` | staff | Approve (optionally edited) → notify farmer |
| `POST /risk/:id/approve` | staff | Approve risk event → create alerts |
| `POST /alerts/broadcast` | staff | Segment broadcast (draft → approval) |
| `POST /home/rebuild/:farmerId` | staff | Rebuild one home doc |
| `POST /farmers` | staff (agent) | Create farmer with assisted consent (writes farmer, consent, phoneIndex) |
| `POST /admin/staff/:uid/role` | admin | Set role + zones claims |
| `POST /privacy/export` | fb | Build export (JSON + summary) for own data; staff on behalf with dataRequest id |
| `POST /privacy/erase` | fb | Create erasure dataRequest (executed by retention job) |
| `POST /privacy/consent/withdraw` | fb | Withdraw purposes |
| `GET /mandi?district=&commodity=` | fb | Latest prices from D1 |
| `GET /mandi/trend?market=&commodity=` | fb | 3-season series from D1 |
| `GET /weather/:h3Cell` | fb | Cached cell forecast (for screens beyond home) |
| `POST /service-requests/:id/notify` | fb (owner) | Read the request, send the email via Resend (`POST https://api.resend.com/emails`, `Authorization: Bearer RESEND_API_KEY`), set `emailStatus`; idempotent (skips if already `sent`); 5 per farmer per day |

### 9.1 Scheduled jobs (5 Cron Triggers max)

| Cron | Job | Notes |
|---|---|---|
| `*/5 * * * *` | `weatherScan` | Pull next batch of active H3 cells (cursor in KV); ≤ 20 cells per run to stay under 50 subrequests and 10 ms CPU; skip cells whose `expiresAt` is in the future; write `weatherCells`; create/merge `riskEvents` drafts |
| `*/10 * * * *` | `alertSender` | Send approved alerts: FCM v1 for app users, WhatsApp templates only if `WHATSAPP_TEMPLATES_ENABLED`, else mark for the team's call list; write farmer `alerts` |
| `30 0 * * *` (06:00 IST) | `homeBuilder` | Rebuild `home/{farmerId}` for farmers active in 30 days, in batches using Firestore `commit` (≤ 500 writes per commit, several runs via cursor if needed) |
| `0 13 * * *` (18:30 IST) | `mandiImport` | Fetch data.gov.in daily prices for launch states → D1 |
| `0 21 * * *` (02:30 IST) | `daily` (retention + email retries) | Retry `serviceRequests` with `emailStatus: 'failed'` (max 5 attempts); Execute erasure requests older than 0 days and ≤ 30 days; inactivity warnings at 3 years; purge expired data; write `job_runs` |

If CPU time is exceeded, reduce batch size; never raise limits that require a paid plan.

**Phase 2 (PHASE_2_SPEC §16.4):** no sixth trigger. The `*/5` run becomes a dispatcher (`weatherScan`, then booking and order cascades with what is left); `*/10` also sends broadcasts; `daily` adds listing expiry, weekly ledger statements, `ml_runs` roll-up and the monthly outlook refresh. **D1 writes (D14):** data jobs run only for pilot districts (`dataDistricts()` of the content `pilotRegions`), and our jobs stop for the day at `D1_DAILY_WRITE_BUDGET` (60,000 of the free 100,000) rows written, tracked in `job_runs`.

## 10. Engines

### 10.1 Recommendation (`apps/api/src/engine/recommend.ts`, pure functions in `packages/shared`)
Inputs: plot (soil, water, agroRegion, district, floodProne), history, target sow date, content bundle (variants, risk calendar), mandi medians (D1). Steps exactly as PRD §8. Output stored in `recommendations` with `engineVersion`. Unit tests with fixtures for at least: flood-prone kharif plot, rainfed plot, rabi wheat region, Northeast tea/pineapple region.

### 10.2 Risk
`evaluateDay(day, thresholds) → RiskFlag[]`; `stageSensitivity(variant, dayOfCrop, threat) → 0..1`; event severity = max flag level × sensitivity. Thresholds and playbooks come from the bundle. Forecast source: MET Norway Locationforecast 2.0 `compact` endpoint, lat/lon truncated to 4 decimals, `User-Agent` set, respect `Expires`/`If-Modified-Since`. Credit "Weather data from MET Norway (CC BY 4.0)" in the app's About screen.

### 10.3 Geo (`packages/shared/src/geo.ts`)
On plot save (client) compute with Turf: area (m² → acres and local unit), centroid, validity (no self-intersection, ≥ 3 points, area 0.01–500 acres). H3 resolution 7 cell from the centroid (`latLngToCell`), geohash precision 7. State/district: the client sends centroid; the Worker (on bootstrap/first plan) resolves district from a simplified district boundary set shipped in the bundle (point-in-polygon) and writes `stateId/districtId/agroRegionId`; the farmer's chosen district is the fallback. Zones are sets of H3 cells; `zoneId` is derived from the plot's cell.

## 11. Mobile app specifics

- Expo dev build with config plugins for `@react-native-firebase/app`, `/auth`, `/messaging`, `@react-native-google-signin/google-signin`, `@maplibre/maplibre-react-native`. Build with `eas build --profile development`.
- Firestore persistence on with cache size 50 MB.
- Map: MapLibre with Esri World Imagery tiles from the ArcGIS Location Platform basemap service (take the current tile URL and token format from Esri's docs; do not guess it) with the required attribution. Confirm at sign-up that no card is needed; if one is, use ISRO Bhuvan imagery instead. Fallback style: OSM-based vector tiles from a free provider without a card, or no satellite (draw on street map) if no key.
- Walk-the-boundary: `expo-location` `watchPositionAsync` with `accuracy: High`, `distanceInterval: 5`; drop points with accuracy > 15 m; simplify with Turf (`simplify`, tolerance 2 m).
- Rive: one `plant.riv` with a state machine input `progress` (0–1) and `weather` (0 clear, 1 cloudy, 2 rain, 3 storm). Placeholder file acceptable until the illustrator delivers.
- Audio: `expo-audio` plays `assets/audio/<lang>/<key>.m4a` or bundle-hosted URLs; fallback `expo-speech`.
- UPI: `upi://pay?pa=<vpa>&pn=<name>&am=<amount>&tn=<ref>&cu=INR` via `Linking.openURL`; the team confirms payment in the console.
- Stage alerts (Phase 1): schedule local notifications with `expo-notifications` (SDK 58 version via `expo install`) for each care task's due day at 07:00 IST; reschedule when crop plans or the bundle change; cap at 30 scheduled at a time.
- Push: RN Firebase messaging; token stored in `users/{uid}.fcmTokens[]` (max 3).
- i18n: `packages/i18n`, languages `hi, en, pa, mr, gu, bn, as` at launch; detect from location and device; fonts Noto Sans + script variants loaded with `expo-font`.
- Design: tokens from `packages/tokens` via NativeWind preset; components in `src/components` (Card, BigButton, IconWord, SpeakerButton, StatusTimeline, Badge, EmptyState, Skeleton, OfflineBanner, ComingSoon).

## 12. Console specifics

- Next.js 16 static export (`output: 'export'`), deployed to Cloudflare Pages. Client-side auth guard; pages fetch with Firebase JS SDK and TanStack Query.
- shadcn/ui components with tokens preset; TanStack Table for lists; react-map-gl + MapLibre for maps (Esri imagery).
- Content editors write to `contentDraft/*` collections (admin only); **Publish content bundle** calls `POST /v1/content/publish`, which validates with Zod, builds the bundle, stores it in KV and bumps `content/{version}`.
- Every mutation writes an audit entry via `POST /v1/admin/audit` (or inside Worker routes).

## 13. Privacy implementation (maps to PRD §10)

- Notice text versioned in the bundle (`notices.<lang>.<version>`); `consents` written on F02 completion and by `POST /farmers` for agent flows.
- Purpose checks: `whatsapp_alerts` gates WhatsApp sends; `research_pseudonymised` gates inclusion in exports for analysis; `offers` gates broadcasts tagged marketing.
- Export: Worker gathers the farmer doc + subcollections + bookings/requests/projects → JSON + plain-language summary; delivered as a download link from KV (TTL 24 h).
- Erasure job: delete farmer subcollections, farmer doc, `home`, index entries, Auth user (Identity Toolkit `accounts:delete`), anonymise bookings/payments that must be kept for tax (replace name/phone with `erased-<hash>`), write one audit line.
- No personal data in Sentry/PostHog (scrub phone, name, coordinates).
- `docs/runbooks/breach.md` with steps and contacts.

## 14. Testing and quality

| Layer | Tooling | Minimum |
|---|---|---|
| Shared logic | Vitest | 90% lines on `geo`, `care`, `risk`, `recommend`, `consent` |
| Security rules | Firebase emulator + `@firebase/rules-unit-testing` | Every role × collection × op |
| Worker | Vitest + Miniflare (wrangler's test pool) | Every route happy path + auth failure + validation failure; webhook signature test |
| Console | Playwright smoke | Login (emulator), approve a recommendation, assign a booking |
| Mobile | Jest/RNTL for components; manual test script on a low-end Android | Onboarding → plan → task done → booking, offline mode |
| Lint/format | ESLint + Prettier, `tsc --noEmit` | Clean in CI |

CI (GitHub Actions, free): install, typecheck, lint, unit tests, rules tests with emulator, build console, `wrangler deploy --dry-run`.

## 15. Deployment

- Firebase: `firebase deploy --only firestore:rules,firestore:indexes` (Spark allows this).
- Worker: `wrangler deploy`; D1 migrations `wrangler d1 migrations apply`.
- Console: Cloudflare Pages from `apps/console/out`.
- Mobile: EAS Build (free tier) → internal testing track on Google Play; OTA via EAS Update channel `production`.
- Domains: `anvaddya.in` (or chosen) on Cloudflare DNS: `api.` → Worker, `console.` → Pages, root → privacy notice and terms (static page in Pages).

## 16. Limits watchlist (alert the founder when reached)

| Limit | Free amount | Early warning at |
|---|---|---|
| Firestore reads | 50K/day | 35K/day |
| Firestore writes | 20K/day | 14K/day |
| Firestore storage | 1 GiB | 700 MB |
| Worker requests | 100K/day | 70K/day |
| Esri tiles | 2M/month | 1.4M |
| WhatsApp templates | paid per message | disabled by flag until a payment method exists |

A small admin widget on C02 shows yesterday's counts from `job_runs` and Firebase usage (manual input if the API is unavailable on Spark).
