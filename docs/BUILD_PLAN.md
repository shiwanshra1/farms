# BUILD_PLAN.md — Phase 1, base app by Tuesday 15 December 2026

Build **Phase 1 only** (PRD §4A). Work in order within each track. One step = one small PR/commit set. Tick a step only when its acceptance criteria (AC) pass. Screen IDs (F.., C..) are from `PRD.md`; § references are `TRD.md`.

**Three agents, three tracks (updated 12 Dec).** Claude Code runs the **app** track (A steps), OpenAI Codex the **api** track (S0b–S2 and the Worker/Firebase B steps), Google Antigravity the **console** track (C steps: console screens, content data, tokens, legal page). `coordination/STEPS.md` says who owns each step and in what order; it wins over the track headings below. B3's data, B4, B6, B7, the console half of B8, B13 and the legal page from B14 moved to the console track as C1–C8. Agents tick progress in `coordination/status/<track>.md`, not in this file.

**Phase 1 Definition of Done (Tuesday night):** an APK on a real Android phone where a farmer can sign in (Google and WhatsApp), consent, mark land, fill the profile, get an approved crop plan, start a crop, see the growing plant, receive stage and weather alerts, see mandi prices and trends, find schemes and insurance, and send a service request that arrives as an email; plus a console where staff onboard farmers, approve plans and alerts, and see the dashboard. Play Store listing and wider testing come after.

---

## Founder to-dos — start today (some take days to approve)

- [ ] Firebase project (Spark), Firestore in **asia-south1**; Android app registered (package e.g. `in.anvaddya.app`) with debug SHA-1; download `google-services.json`.
- [ ] Google Sign-In: OAuth consent screen + Web client ID in the same Google Cloud project.
- [ ] **Meta WhatsApp Business: start now.** Meta developer app, WhatsApp product, business number, permanent token, webhook. Business verification can take days; the free test number works for development.
- [ ] Cloudflare account; domain on Cloudflare DNS (for `api.` and `console.`); create a KV namespace and a D1 database.
- [ ] Resend API key (keep it out of the repo; give it to the Worker with `wrangler secret put RESEND_API_KEY`). Verify a sending domain; until then Resend only delivers to your own account email, which is fine for Phase 1.
- [ ] data.gov.in API key (Agmarknet).
- [ ] Esri ArcGIS Location Platform key (confirm no card is needed; otherwise draw on a street map until Bhuvan imagery is added).
- [ ] Expo account (EAS free tier). For Tuesday's APK use EAS internal distribution or a local build (`npx expo run:android --variant release`); no Play Console needed yet. The Play Console's one-time US$25 fee needs a payment method, so arrange that before the store release.
- [ ] Pick 2–3 launch districts so risk calendars, schemes and mandi mapping can be seeded for them.

---

## Saturday 12 Dec (tonight) — Foundation

### Shared (one session, before splitting into two)

**[ ] S0 Monorepo** — Turborepo + pnpm 10.28 (hoisted), TypeScript 5.9.3 strict, ESLint, Prettier, Vitest, root scripts from AGENTS.md, `.env.example` / `.dev.vars.example`, CI. Reuse `monorepo-draft-partial.zip`.
- AC: `pnpm install && pnpm typecheck && pnpm lint && pnpm test` pass; layout matches TRD §4.

**[ ] S1 Shared models (Phase 1 collections)** — Zod schemas from TRD §1A/§7 incl. `serviceRequests`; roles, purposes, `hi`/`en`; `geo` (area, centroid, validity, H3 res 7, geohash, local units), `care.computeTasks`, `format`.
- AC: unit tests for area (±1%), H3 cell of a fixed point, task due dates incl. rain shift, ₹ formatting pass.

**[ ] S2 Firebase rules + emulators + seed** — rules for Phase 1 collections (TRD §8), indexes, emulator config, `pnpm seed` with 5 demo farmers in 2 states.
- AC: rules tests pass for farmer / staff / admin / anonymous on every Phase 1 collection.

### Track A — App
**[ ] A1 Expo dev build** — Expo SDK 58, expo-router, NativeWind preset from `packages/tokens`, React Native Firebase (app, auth, firestore with persistence, messaging), Google Sign-In config plugin, Noto Sans + Noto Sans Devanagari.
- AC: dev build runs on an Android phone or emulator and connects to the Firestore emulator.

**[ ] A2 Design system** — Card, BigButton, IconWord, SpeakerButton (`expo-speech` in hi/en for now), Badge, StatusTimeline, EmptyState, Skeleton, OfflineBanner, ComingSoon; `/dev/kitchen-sink` route.
- AC: kitchen sink renders in hi and en; tap targets ≥ 56 dp.

**[ ] A3 i18n + F01 Language + F02 Consent + F03 Google sign-in**
- AC: language choice persists; cannot pass F02 without the core purpose; Google sign-in works; after sign-in a `consents` doc exists with notice version, purposes, language, method and time.

### Track B — Console + Workers
**[ ] B1 Worker skeleton** — Hono, Firebase ID-token verification (JWKS cached in KV), role middleware, Zod validation, service-account token cache, Firestore REST client, D1 migrations, `GET /v1/health`.
- AC: 401 without token, 403 with the wrong role; Firestore REST read/write works on the emulator.

**[ ] B2 Auth bootstrap + roles** — `POST /v1/auth/bootstrap` (users, emailIndex, claims), `POST /v1/admin/staff/:uid/role`; a one-off script that makes the founder `admin`.
- AC: a new Google user becomes `farmer`; the founder becomes `admin` and the claim shows after a token refresh.

**[ ] B3 Content package + bundle** — `packages/content` JSON with **about 20 crops** (wheat, paddy, maize, mustard, sugarcane, cotton, soybean, chana, arhar, moong, bajra, jowar, groundnut, potato, onion, tomato, ginger, tea, pineapple, orange) with regional variants for the launch regions, stages, care templates, playbooks for 7 threats, thresholds, risk calendars for launch districts, central schemes + launch-state schemes, privacy notice v1 (hi/en), district → soil guess table. `pnpm content:publish` → KV; `GET /v1/content/bundle` with ETag.
- AC: bundle validates with Zod; every agronomic number is marked `PLACEHOLDER` for the founder to verify; the app can fetch it.

**[ ] B4 Console shell + C01 login** — Next.js 16 static export, shadcn/ui with tokens, Firebase JS auth, role guard, sidebar with Phase 1 pages plus every later page greyed with a "Soon" badge (PRD §4A) opening a shared Coming soon page.
- AC: only `admin` / `zone_manager` can enter; others see "No access"; all later-phase pages are listed and open the Coming soon page.

---

## Sunday 13 Dec — Land, profile, recommendations, console onboarding

### Track A — App
**[ ] A4 F04 About you** — name, state, district, village, 18+ checkbox.
- AC: under-18 is blocked; farmer doc created with state and district IDs.

**[ ] A5 F05 Mark land** — MapLibre with satellite (or street fallback), tap corners and walk the boundary, undo/clear, live area in acre + local unit, validity checks; saves centroid, H3 cell, geohash.
- AC: a drawn plot saves with the right area; a self-intersecting polygon is rejected with a clear message; walk mode drops points with accuracy worse than 15 m.

**[ ] A6 F06 Soil + F07 Water + F08 History + F09 Alerts** — soil guess from the bundle's district table, confirm or override.
- AC: all saved; lands on Today; works offline and syncs later.

**[ ] A7 F13 Plots + F14 Plot detail**
- AC: list and detail show map, soil, water, history; editing soil and water works.

**[ ] A8 F15 Plan this season + F16 Compare + F17 Start season**
- AC: "Ask for a plan" creates a recommendation request; pending state shown; after approval, crop cards show fit, risk %, investment, return, care, verdict and reasons (including flood/drought window reasons); Start season creates crop plans whose areas sum to the plot.

### Track B — Console + Workers
**[ ] B5 Recommendation engine** — pure functions in `packages/shared` per PRD §8, including district risk windows (flood, drought, hail, heat, frost); `POST /v1/plans/request`, `/plans/:id/run`, `/plans/:id/approve`; mandi medians from bundle placeholders until B9.
- AC: fixtures pass — a flood-prone kharif plot avoids long crops in the flood window; a rainfed plot avoids high-water crops; output stored with `engineVersion`.

**[ ] B6 C03 Approval queue (recommendations)** — drafts with farmer and plot context and reasons; Approve / Edit and approve / Reject with note.
- AC: approving sends a push (or records it if the farmer has no token) and the farmer sees the plan in F15.

**[ ] B7 C05 Farmers list + add + CSV import, C06 farmer page (basic)** — filters (state, district, village, last active); add-farmer form (consent method `agent_verbal` with a note); CSV import with a validation report; farmer page with profile, consents, plots, crop plans, recommendations, service requests (status editable).
- AC: a 20-row CSV import creates farmers and `phoneIndex` entries; a farmer who later verifies that phone on WhatsApp attaches to the same record (wired in B12).

---

## Monday 14 Dec — Timeline, alerts, weather, mandi, schemes, service form

### Track A — App
**[ ] A9 F18 Add running crop + F19 Timeline + F20 Care plan** — Rive plant (`progress`, `weather` inputs; a placeholder `.riv` is fine), stage name, day X of Y, upcoming tasks, "I did it" → `logs` (`task_done`).
- AC: a crop sown 30 days ago shows day 31 and the right stage; marking a task done writes one doc.

**[ ] A10 Stage alerts** — `expo-notifications` local notifications for care tasks at 07:00 IST, rescheduled on changes; F40 inbox lists alerts and tasks.
- AC: a task due tomorrow notifies at 07:00; the inbox shows it; tapping opens the crop.

**[ ] A11 F10 Today + F11 Alert detail + F12 Weather** — Today reads only `home/{farmerId}` + bundle; alert card buttons Done / Remind me tomorrow / Listen / Request help (opens F25).
- AC: Today costs one Firestore read (check emulator logs); offline banner with cached data.

**[ ] A12 F31 Mandi + F32 Trend** — nearest 3 mandis for my crops; 3-season chart with an "expected range" for the coming month.
- AC: data from `GET /v1/mandi` and `/v1/mandi/trend`; empty states when data is missing.

**[ ] A13 F34 Schemes + F35 Insurance** — eligibility from profile + state from the bundle; detail with documents and the official link; Help buttons open F25 prefilled.
- AC: a farmer in each launch state sees central + their state's schemes; the PMFBY deadline for their season shows.

**[ ] A14 F24 Seva grid + F25 Request a service** — PRD §6.4A: GPS location (or a plot), contextual fields, success screen; "My requests" in F36.
- AC: request saved to `serviceRequests`, notify called, status visible; a 6th request in one day is blocked with a message.

### Track B — Console + Workers
**[ ] B8 Weather scan + risk alerts** — MET Norway client (User-Agent, `Expires`, 4-decimal coords), `weatherScan` cron over active H3 cells with a cursor, thresholds + stage sensitivity, `weatherCells`, `riskEvents` drafts; risk approvals in C03; `alertSender` cron sends FCM and writes farmer `alerts`.
- AC: a seeded heavy-rain forecast creates one event per threat per cell listing affected farmers; approving it delivers a push and an `alerts` doc; runs stay within 50 subrequests and 10 ms CPU.

**[ ] B9 Mandi import** — `mandiImport` cron from data.gov.in into D1 for launch states; mandi → district mapping in content; `GET /v1/mandi`, `/v1/mandi/trend` (same-month 3-year median + recent direction).
- AC: yesterday's prices present for launch districts; trend returns up to 36 months where data exists.

**[ ] B10 Home builder** — `homeBuilder` cron (06:00 IST) + `POST /v1/home/rebuild/:id`, also triggered after plan approval, crop start and risk approval.
- AC: `home` holds weather, top alert, crop cards and price nudge; 1,000 demo farmers processed with cursors within free limits.

**[ ] B11 Service request email (Resend)** — `POST /v1/service-requests/:id/notify` per TRD §9; HTML + text email; retries in the `daily` cron; idempotent.
- AC: a request from the app reaches the founder's inbox within a minute with working Google Maps and console links; a forced failure is retried and marked; `RESEND_API_KEY` comes only from Wrangler secrets.

---

## Tuesday 15 Dec — WhatsApp, analytics, offline, fixes, APK

### Track A — App
**[ ] A15 WhatsApp login + linking in the app** — F03 Verify on WhatsApp (start, open `wa.me`, poll, custom-token sign-in); F36 Link Google / Link WhatsApp.
- AC: full round trip on a real phone with the Meta test number; linking ends on one uid.

**[ ] A16 F36 Profile + F37 My data and privacy (minimal) + F38 Contact us + every Coming soon entry**
- AC: consent switches withdraw purposes; Download / Delete / Complaint create privacy-type service requests that email the founder; every entry in PRD §4A "Everything else stays visible" exists in the app and opens the shared Coming soon screen with a working Notify me switch.

**[ ] A17 Offline and performance pass** — check every Phase 1 screen offline; bundle cached on disk; skeletons; test on a 3 GB RAM phone.
- AC: onboarding and Today work in airplane mode after first load; cold start under 4 s on the test phone.

**[ ] A18 APK** — EAS internal distribution (or local release build), icon and splash, version 0.1.0.
- AC: the APK installs on two Android phones and passes the Phase 1 DoD walkthrough.

### Track B — Console + Workers
**[ ] B12 WhatsApp webhook, login and alerts** — TRD §6.2 (start, status, webhook with signature check, custom token, attach staff-created farmers by phone, rate limits); inbound `STOP` withdraws WhatsApp alerts; `alertSender` sends WhatsApp templates only when `WHATSAPP_TEMPLATES_ENABLED=true` and the farmer opted in, otherwise in-window replies only.
- AC: bad signature → 401; a LOGIN code verifies within 5 s; STOP updates consent; with the flag off no paid template is ever sent (unit test).

**[ ] B13 C02 Analytics dashboard** — tiles: farmers onboarded (vs the 50 target), weekly active, plots and acres, crops running by crop, recommendations pending/approved, risk alerts sent/acted on, service requests by type and status; map of plots coloured by crop or risk; counts via `count()` queries.
- AC: numbers match seeded data; dashboard load ≤ 50 Firestore reads.

**[ ] B14 Hardening and deploy** — rerun rules tests, audit log on console mutations, Sentry in Worker and console; deploy rules + indexes, the Worker (`api.`), the console to Cloudflare Pages (`console.`), and the privacy notice and terms page.
- AC: production deploy works end to end with the APK; no secret in the repo (`git grep` for key patterns is clean).

---

## After Tuesday (not Phase 1 build work)
Verify all PLACEHOLDER content, record voice notes, lawyer review of the notice and terms, Play Console listing and closed testing, onboard the first farmers. Then plan Phase 2 (PRD §4A).
