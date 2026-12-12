# Status — app track (Claude Code: app + API)

Only the app agent edits this file.

## Steps
(Tick a step here only when every acceptance criterion passes. Write how you verified each one.)

- [x] S0b — ESLint 10 + typescript-eslint flat config (`eslint.config.mjs`), Prettier `endOfLine: auto`, root scripts from AGENTS.md (unbuilt ones print which step wires them).
  Verified 12 Dec: `pnpm lint` clean over 33 files and flags a probe `any`; typecheck passes in all 4 packages; 13/13 tests pass; `pnpm dev:api`/`seed` print their placeholder; `pnpm check:lane` passes (founder-check warnings only for root files).
- [x] S1 — Zod models for every Phase 1 collection (TRD §7) incl. `serviceRequests`; 4 roles + claims; consent per PRD §10; `geo` (Turf area/centroid/kinks, H3 res 7, geohash 7, local units), `care.computeTasks`, `format`; paths; base API contracts.
  Verified 12 Dec (`pnpm test`: 45 shared + 4 server pass): area within ±1% of an independent spherical formula (and a 100 m square ≈ 2.471 acres); H3 res-7 cell of (37.3615593, −122.0553238) = `87283472bffffff` (h3-js README value); geohash = `u4pruyd` (reference example); task due dates incl. month/year ends, rain shift (≥ 5 mm moves a rain-sensitive task one day; < 5 mm or non-sensitive tasks don't), Today window; `formatINR(125000)` = `₹1,25,000` and lakh/crore grouping. Typecheck and lint clean; `pnpm check:lane` passes.
- [ ] A1 — **in progress, blocked on Windows long paths (see Hand-off notes).** Code done: Expo SDK 58.1 app in `apps/mobile` (expo-router, NativeWind with the `packages/tokens` preset, RN Firebase 27.2 app/auth/firestore/messaging with persistence + 50 MB cache, Google Sign-In plugin, Noto Sans + Noto Sans Devanagari, dev home screen with a "Check connection" button that writes and reads `_dev/ping` on the Firestore emulator). Typecheck/lint/tests pass. Not yet verified on a device.
- [ ] S2
- [ ] B1
- [ ] B2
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
(What you need from another lane or from `packages/shared`. The founder passes it on.)
- **Console (C3 login):** the real Firebase project is `anvaddya-farms`; web app "Anvaddya Console (Web)" (`1:121363520757:web:af958761afae177338f9bc`). Its public config is already in `farms-antigravity/apps/console/.env.local` (git-ignored, written 12 Dec on the founder's request). Console: use the emulator in dev/tests and this project in production builds.
- **Console (C2 content data):** shared content schemas changed in S1: money is integer rupees (`costPerAcreRs`, not paise); water sources are `canal | tubewell | borewell | pond | rainfed`; state IDs are plain strings (ISO 3166-2:IN suffix like `UP`). Please follow these in `packages/content/data/`.

## Proposed decisions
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
- **BLOCKED on A1 (needs founder), 12 Dec:** the native build now gets through Java, Kotlin and the library C++ modules, but the app's C++ step fails: `Filename longer than 260 characters` (a 339-character object path from react-native-gesture-handler codegen). Fix needs two changes on this PC: (1) turn on Windows long paths (admin PowerShell: `New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force`); (2) install CMake 3.31+ in Android Studio (SDK Manager → SDK Tools → CMake, show package details, tick 3.31.x). Then Claude sets `cmakeVersion` and rebuilds. The earlier loopback/emulator blockers are solved (see the build-fixes note below).
- 12 Dec: **Production Firebase set up** (founder request): project `anvaddya-farms` (number 121363520757, Spark, no billing). Android app `in.anvaddya.app` (`1:121363520757:android:65d0a6fcf03e2b4738f9bc`) with debug SHA-1s `E3:9D:…:47:82` (PC `~/.android/debug.keystore`) and `5E:8F:…:F6:25` (Expo's `android/app/debug.keystore`, used by dev builds); web app for the console. Local only, git-ignored: `apps/mobile/google-services.json`, `apps/mobile/.env`, console `.env.local`. `firebase/` has `firebase.json` (Firestore asia-south1), deny-all `firestore.rules` and `.firebaserc` → anvaddya-farms; S2 replaces the rules and adds indexes + emulator config.
- **Founder must click (Firebase console, project anvaddya-farms):** (1) Authentication → Get started → Sign-in method → Google → Enable, choose the support email, Save; copy the Web client ID into `apps/mobile/.env` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; then re-download `google-services.json` (it gains the OAuth client) or ask Claude to fetch it. (2) Approve Claude's `firebase deploy --only firestore` (creates the asia-south1 database with deny-all rules), or in Firestore → Create database → asia-south1 → production mode yourself. Do NOT upgrade to Blaze.
- **Android build fixes on this PC (A1):** Java's NIO loopback fails with the default temp dir (8.3 short name), and the NDK fails when the SDK path has a space. `pnpm --filter @anvaddya/mobile android` (`apps/mobile/scripts/run-android.mjs`) now sets a short Java temp dir and uses the junction `C:\dev\android-sdk` → the real SDK. Kotlin raised to 2.3.21 (Firebase Android libs need it).

