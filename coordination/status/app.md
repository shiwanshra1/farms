# Status — app track (Claude Code: app + API)

Only the app agent edits this file.

## Steps
(Tick a step here only when every acceptance criterion passes. Write how you verified each one.)

- [x] S0b — ESLint 10 + typescript-eslint flat config (`eslint.config.mjs`), Prettier `endOfLine: auto`, root scripts from AGENTS.md (unbuilt ones print which step wires them).
  Verified 12 Dec: `pnpm lint` clean over 33 files and flags a probe `any`; typecheck passes in all 4 packages; 13/13 tests pass; `pnpm dev:api`/`seed` print their placeholder; `pnpm check:lane` passes (founder-check warnings only for root files).
- [x] S1 — Zod models for every Phase 1 collection (TRD §7) incl. `serviceRequests`; 4 roles + claims; consent per PRD §10; `geo` (Turf area/centroid/kinks, H3 res 7, geohash 7, local units), `care.computeTasks`, `format`; paths; base API contracts.
  Verified 12 Dec (`pnpm test`: 45 shared + 4 server pass): area within ±1% of an independent spherical formula (and a 100 m square ≈ 2.471 acres); H3 res-7 cell of (37.3615593, −122.0553238) = `87283472bffffff` (h3-js README value); geohash = `u4pruyd` (reference example); task due dates incl. month/year ends, rain shift (≥ 5 mm moves a rain-sensitive task one day; < 5 mm or non-sensitive tasks don't), Today window; `formatINR(125000)` = `₹1,25,000` and lakh/crore grouping. Typecheck and lint clean; `pnpm check:lane` passes.
- [x] A1 — **done 12 Dec.** Verified: `pnpm --filter @anvaddya/mobile android` builds and installs the dev build on emulator-5554 (Pixel API 36); Metro on 8081 bundles 1821 modules; the dev home shows Noto Sans + Devanagari text, and "Check connection" shows "✓ Connected (4668 ms)" and the `_dev/ping` doc appears in the Firestore emulator (`demo-anvaddya`, 127.0.0.1:8080, reached via 10.0.2.2). Typecheck, lint, tests, lane check pass. Code done: Expo SDK 58.1 app in `apps/mobile` (expo-router, NativeWind with the `packages/tokens` preset, RN Firebase 27.2 app/auth/firestore/messaging with persistence + 50 MB cache, Google Sign-In plugin, Noto Sans + Noto Sans Devanagari, dev home screen with a "Check connection" button that writes and reads `_dev/ping` on the Firestore emulator). Typecheck/lint/tests pass. Not yet verified on a device.
- [x] S2 — **done 12 Dec.** `firebase/firestore.rules` for all 16 Phase 1 collections (TRD §8), `firestore.indexes.json` (TRD §7.4 Phase 1 + the console's sorted queries), emulator config in `firebase.json` (Auth 9099, Firestore 8080, UI 4000), `firebase/` is now workspace package `@anvaddya/firebase` with pinned firebase-tools 15.39. Verified: `pnpm test:rules` → **593 tests pass** (7 callers × every Phase 1 collection × get/list/create/update/delete, plus field cases); with allow-all rules swapped in, 425 of them fail, so the deny cases bite. `pnpm emulators` + `pnpm seed` → 5 demo farmers in UP (Ballia, 3) and HR (Karnal, 2) with consent, phoneIndex, plots (shared geo), 3 crop plans, 2 recommendation requests, 1 service request, and 6 Google logins in the Auth emulator with role claims (admin, zone manager, 2 agents, 2 farmers); every doc passes the shared Zod schemas; re-running is safe. Typecheck, lint, tests, lane check pass.
- [x] B1 — **done 12 Dec.** `apps/api`: Hono 5 Worker (`wrangler.jsonc`, KV + D1 bindings with placeholder IDs), `requireAuth` (401) / `requireRole`·`requireStaff`·`requireAdmin` (403), Zod body validation with shared schemas (400), `{ error: { code, message } }` errors, CORS from `ALLOWED_ORIGINS`, `GET /v1/health`, D1 migration `0001_init.sql` (TRD §7.5 tables, phones only as hashes). `packages/server`: one `FirebaseConfig` for service account or emulators (loopback only), ID-token keys cached in KV `jwks:securetoken` (1 h, refetch once on rotation), Firestore REST client works against the emulator. Verified: API tests 23 pass (401 no/garbage/expired/forged/other-project token; 403 farmer→staff, agent→admin; 400 bad body; KV key cache + rotation; CORS; emulator tokens only with a loopback emulator host; migrations apply twice on SQLite); `pnpm test:rules` now also runs 5 emulator tests (Firestore set/get/merge/create/query/collection group, Auth-emulator token verify + custom claims) — all pass; `wrangler deploy --dry-run` builds (49 KiB). Typecheck, lint, tests, lane check pass.
- [x] B2 — **done 12 Dec.** `POST /v1/auth/bootstrap` (users/{uid}, emailIndex, attaches an agent-created farmer with the same verified email unless it already has a login, new logins become `farmer` with a fresh `farmerId`, staff roles kept, claims only rewritten when they change), `POST /v1/admin/staff/:uid/role` (admin only; agents/zone managers need ≥1 zone; no self-demotion; mirrors users/{uid}; D1 `audit_log` row), one-off `pnpm --filter @anvaddya/api make-admin -- --email <you>`. Verified on the emulators (`pnpm test:rules`, 6 API end-to-end tests): a new Google user → `farmer` and the refreshed token carries `role` + `farmerId`; the script makes the founder `admin`, the old token is still refused (403) and the refreshed one says `admin`; the admin makes a helper an `agent` with zones, which shows after refresh, and that agent gets 403 on admin routes. Unit tests 28 (401/400/403/409 paths). Typecheck, lint, tests, lane check pass.
- [ ] A2
- [ ] A3
- [ ] B3
- [ ] A4
- [ ] A5
- [ ] B5
- [ ] A6
- [ ] A7
- [ ] A8
- [ ] B9
- [ ] B11
- [ ] A9
- [ ] A10
- [ ] B8
- [ ] B10
- [ ] A11
- [ ] A12
- [ ] A13
- [ ] A14
- [ ] B12
- [ ] A15
- [ ] A16
- [ ] A17
- [ ] B14
- [ ] A18

## Requests to other tracks
- **Founder (root config, B1):** please OK changing root `dev:api` from the placeholder to `pnpm --filter @anvaddya/api dev`. Until then run that command directly.
- **Console, after S2 rules (12 Dec):** the console runs under real rules once it uses the emulator (`NEXT_PUBLIC_USE_EMULATOR=true`, now in the git-ignored `apps/console/.env.development.local`). Changes the console needs so agents and zone managers are not denied: (1) farmers list with zone "all" must query `where('zoneId', 'in', claims.zones)` for non-admins; (2) farmer page: query `recommendations` and `serviceRequests` with `where('zoneId', '==', farmer.zoneId)` as well as `farmerId`; (3) dashboard: the `cropPlans` collection-group count is admin-only (crop plans have no zone), so hide or skip it for other roles; (4) risk approval cannot fall back to a direct Firestore update (client writes to `riskEvents` are denied, as TRD §8 says): wait for B8's Worker route. Recommendation approve/reject and service-request status updates work directly. Seeded logins: see `firebase/seed/seed.ts`.
(What you need from another lane or from `packages/shared`. The founder passes it on.)
- **Console (C3 login):** the real Firebase project is `anvaddya-farms`; web app "Anvaddya Console (Web)" (`1:121363520757:web:af958761afae177338f9bc`). Its public config is already in `farms-antigravity/apps/console/.env.local` (git-ignored, written 12 Dec on the founder's request). Console: use the emulator in dev/tests and this project in production builds.
- **Console (C2 content data):** shared content schemas changed in S1: money is integer rupees (`costPerAcreRs`, not paise); water sources are `canal | tubewell | borewell | pond | rainfed`; state IDs are plain strings (ISO 3166-2:IN suffix like `UP`). Please follow these in `packages/content/data/`.

## Proposed decisions
- **B1: Worker tests run in Node** (Vitest + Hono's `app.request`, in-memory KV, SQLite for migrations) instead of the Miniflare pool TRD §14 names, because Windows Application Control blocks Cloudflare's unsigned `workerd.exe` on the founder's PC (so `wrangler dev` and `wrangler d1 … --local` cannot run there). CI (Linux) could add Miniflare later.
- **S2: staff may create `phoneIndex` entries** (deviation from TRD §8 "client write denied"): the console's CSV import writes farmer + consent + phoneIndex in one batch. Rules allow staff to *create* (never overwrite) `phoneIndex/{e164}` with only `farmerId`, when that farmer exists after the batch, is in their zone and has exactly that phone; a `uid` can only be attached by the Worker. Alternative: move CSV import to a Worker route.
- **S2: dev emulator uses the real project id** (`anvaddya-farms`, from the git-ignored `firebase/.firebaserc`) because both apps' configs carry it; emulators never touch production. Without `.firebaserc` the scripts fall back to `demo-anvaddya`. Rules tests use `demo-anvaddya-rules`.
- **S2: CI should run `pnpm test:rules`** (ubuntu runners have Java): founder to add a step to `.github/workflows` (founder-gated).
(Anything the docs don't cover that you decided. The founder copies accepted ones into `docs/decisions.md`.)
- **S0b: lint runs once from the root** (`pnpm lint` = `eslint .`), not per package, so console-lane packages need no lint script. Not type-aware, to stay fast; `pnpm typecheck` covers types.
- **S0b: Prettier is not in the CI gate yet.** About 32 existing files (docs, tokens, scripts) are not Prettier-formatted. Suggest the founder runs `pnpm format` once on `main`, then adds `pnpm format:check` to CI. A root `.gitattributes` with `* text=auto eol=lf` would stop CRLF noise on Windows (founder-gated file).
- **S0b: root scripts use `pnpm -r`, not Turbo** (founder OK, 12 Dec): Windows Application Control blocks `turbo.exe` on the founder's PC. `turbo` and `turbo.json` stay but are unused. Suggest updating TRD §3/§4 and removing Turbo later.
- **S1: optional consent purposes all start OFF**, including WhatsApp alerts. PRD F02 says "WhatsApp alerts ON suggested", but AGENTS.md says optional purposes default to off (and pre-ticked boxes are weak consent under DPDP). Founder confirmed 12 Dec; PRD F02 updated to match.
- **S1: models follow TRD §7; the draft's later-phase models were removed** (bookings, partners, setupProjects, requests, dataRequests, tickets, zones). Phase 1 privacy requests go through `serviceRequests` types `privacy_*`. Re-add them when their phase starts.
- **S1: money is integer rupees everywhere** (AGENTS.md), replacing the draft's paise.
- **S1: rain shift follows PRD §6.3** (one day when ≥ 5 mm is forecast on the due day), replacing the draft's "up to 3 days past any rain". Today shows tasks due tomorrow and today plus undone tasks up to 3 days overdue (PRD §8).
- **S1: risk defaults follow PRD §8** (wind 40 km/h, heat 40 °C, cold 4 °C, frost 2 °C); the draft had 50/42/3. Dry-spell length (10 days) is a placeholder.
- **S1: geo uses the individual Turf 7.5 modules** (`@turf/area`, `centroid`, `kinks`, `helpers`) instead of `@turf/turf`, to keep the app bundle small.
- **S1: bigha, katha and killa sizes are placeholders** (`// PLACEHOLDER — founder to verify` in `packages/shared/src/geo.ts`). Acre and guntha (40 per acre) are exact.
- **S1: the notice version is not hard-coded**; `needsConsent(latest, currentVersion)` takes it from the content bundle.

## Hand-off notes
(3–5 lines at the end of each session: date, steps done, next step, blockers.)
- 12 Dec: S0b done (lint config + root scripts on `pnpm -r`), merged as PR #1.
- 12 Dec: S1 done (shared models + geo/care/format, 45 tests). Merge it fast: the console's C2/C3 use these schemas. Next: A1 Expo dev build.
- 12 Dec: S1 merged (PR #3), PRD F02 updated (PR #4). Started A1.
- 12 Dec: A1 unblocked after the founder turned on Windows long paths and installed CMake 3.31.6; the wrapper now writes `android/local.properties` with the junction SDK and the newest CMake ≥3.31. A1 done. Next: S2 (rules + tests, emulator config, seed).
- 12 Dec: **Production Firebase set up** (founder request): project `anvaddya-farms` (number 121363520757, Spark, no billing). Android app `in.anvaddya.app` (`1:121363520757:android:65d0a6fcf03e2b4738f9bc`) with debug SHA-1s `E3:9D:…:47:82` (PC `~/.android/debug.keystore`) and `5E:8F:…:F6:25` (Expo's `android/app/debug.keystore`, used by dev builds); web app for the console. Local only, git-ignored: `apps/mobile/google-services.json`, `apps/mobile/.env`, console `.env.local`. `firebase/` has `firebase.json` (Firestore asia-south1), deny-all `firestore.rules` and `.firebaserc` → anvaddya-farms; S2 replaces the rules and adds indexes + emulator config.
- **Founder must click (Firebase console, project anvaddya-farms):** (1) Authentication → Get started → Sign-in method → Google → Enable, choose the support email, Save; copy the Web client ID into `apps/mobile/.env` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; then re-download `google-services.json` (it gains the OAuth client) or ask Claude to fetch it. (2) Approve Claude's `firebase deploy --only firestore` (creates the asia-south1 database with deny-all rules), or in Firestore → Create database → asia-south1 → production mode yourself. Do NOT upgrade to Blaze.
- **Android build fixes on this PC (A1):** Java's NIO loopback fails with the default temp dir (8.3 short name), and the NDK fails when the SDK path has a space. `pnpm --filter @anvaddya/mobile android` (`apps/mobile/scripts/run-android.mjs`) now sets a short Java temp dir and uses the junction `C:\dev\android-sdk` → the real SDK. Kotlin raised to 2.3.21 (Firebase Android libs need it).
- 12 Dec: S2 done: rules + 593 rules tests, indexes, emulator config, `pnpm emulators` / `pnpm seed` / `pnpm test:rules`. Rules and indexes deploy to anvaddya-farms with `pnpm --filter @anvaddya/firebase deploy:rules` once the founder creates the Firestore database (or approves the deploy). Next: B1.
- 12 Dec: B1 done (Worker skeleton). **Local limits on this PC:** Windows Application Control blocks `workerd.exe`, so `wrangler dev` / local D1 do not run here; tests and `--dry-run` do. Options if you need the API running locally: run it in WSL, or allow the file in your Application Control policy (your call, it is a security setting). **Founder, before the first deploy:** `wrangler login`, `wrangler kv namespace create KV`, `wrangler d1 create anvaddya` (put both IDs in `apps/api/wrangler.jsonc`), `wrangler d1 migrations apply DB --remote`, and `wrangler secret put FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` from a service-account key you create in the Firebase console (never commit it). Next: B2.
- 12 Dec: B2 done. **Founder, to make yourself admin in production** (after Google sign-in is enabled): (1) sign in once to the console or app with your Google account; (2) Firebase console → Project settings → Service accounts → Generate new private key, save it outside the repo (e.g. `C:\keys\anvaddya-sa.json`), never commit or paste it; (3) run `$env:GOOGLE_APPLICATION_CREDENTIALS='C:\keys\anvaddya-sa.json'; pnpm --filter @anvaddya/api make-admin -- --email <your email>`; (4) sign out and in again. The bootstrap route itself needs the API deployed (see B1 note). Next: A2.

