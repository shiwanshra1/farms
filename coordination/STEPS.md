# Step assignments (founder-owned)

Every step from `docs/BUILD_PLAN.md` has exactly one owner (Claude Code or Antigravity), so the two agents never take the same work. Agents read this file but never edit it; they tick progress in their own file in `coordination/status/`. Acceptance criteria are in `docs/BUILD_PLAN.md` (C steps reuse the AC of the B step they came from).

**Already done by setup (12 Dec):** monorepo skeleton from the draft (pnpm + Turborepo + TypeScript, `packages/shared`, `server`, `tokens`, `i18n` drafts, 9 passing tests), CI, lane check, worktree scripts, env examples.

## app — Claude Code — branch `track/app` (app + API + Firebase + shared models)

Claude does the foundation first (everyone needs it), then alternates API and app steps so each screen's API exists just before the screen. S0b, S1 and S2 may edit `packages/shared` and root config without asking again; after S2, ask the founder first each time.

| Order | Step | Notes |
|---|---|---|
| 1 | S0b Finish monorepo: ESLint + Prettier config, root scripts from AGENTS.md (`dev:*`, `emulators`, `test:rules`, `seed`, `content:publish`, `bundle:build`) | can start now |
| 2 | S1 Shared models (Phase 1 collections) | merge fast: the console needs it |
| 3 | A1 Expo dev build | |
| 4 | S2 Firebase rules + emulators + seed | |
| 5 | B1 Worker skeleton | |
| 6 | B2 Auth bootstrap + roles | |
| 7 | A2 Design system | |
| 8 | A3 i18n + F01 Language + F02 Consent + F03 Google sign-in | |
| 9 | B3 Content **validation, `pnpm content:publish`, `GET /v1/content/bundle`** (the JSON data itself is C2) | real data after C2 merges |
| 10 | A4 F04 About you | |
| 11 | A5 F05 Mark land | |
| 12 | B5 Recommendation engine + plan routes (approve → push) | |
| 13 | A6 F06 Soil + F07 Water + F08 History + F09 Alerts | soil table from C2; mock until merged |
| 14 | A7 F13 Plots + F14 Plot detail | |
| 15 | A8 F15 Plan + F16 Compare + F17 Start season | |
| 16 | B9 Mandi import + `/v1/mandi`, `/v1/mandi/trend` | |
| 17 | B11 Service request email (Resend) | |
| 18 | A9 F18 Add crop + F19 Timeline + F20 Care plan | |
| 19 | A10 Stage alerts | |
| 20 | B8 Weather scan + risk events + alertSender (API side; console screen is C6) | |
| 21 | B10 Home builder | |
| 22 | A11 F10 Today + F11 Alert + F12 Weather | |
| 23 | A12 F31 Mandi + F32 Trend | |
| 24 | A13 F34 Schemes + F35 Insurance | needs C2 |
| 25 | A14 F24 Seva grid + F25 Request a service | |
| 26 | B12 WhatsApp webhook, login, alerts | |
| 27 | A15 WhatsApp login + linking | |
| 28 | A16 Profile, privacy, contact, every Coming soon entry | |
| 29 | A17 Offline and performance pass | |
| 30 | B14 Hardening and deploy (rules, Worker, console + legal page to Pages) | after C8 |
| 31 | A18 APK | last |

This is a lot for one agent by Tuesday. If time runs short, cut from the bottom (A17, B12/A15 WhatsApp login, B8 weather alerts) rather than skipping checks.

## console — Google Antigravity — branch `track/console`

| Order | Step | Was | Needs first |
|---|---|---|---|
| 1 | C1 Design tokens: review `packages/tokens`, add the Tailwind 4 theme for the console, brand colours from `docs/PRD.md` | new | — (can start now) |
| 2 | C2 Content data: JSON in `packages/content/data/` for ~20 crops, stages, care templates, 7 threat playbooks, thresholds, risk calendars for launch districts, central + launch-state schemes, privacy notice v1 (hi/en), district → soil table. Every number `PLACEHOLDER` | data half of B3 | — (follow TRD shapes; Claude adds Zod validation in B3) |
| 3 | C3 Console shell + C01 login (Next.js static export, shadcn/ui, role guard, sidebar with all later pages greyed "Soon") | B4 | S1 (roles) |
| 4 | C4 Farmers list + add + CSV import + farmer page (and a 20-row demo CSV in `packages/content/demo/`) | B7 | S2 |
| 5 | C5 Approval queue for recommendations (C03) | B6 | B5 contract; mock until merged |
| 6 | C6 Risk alert approvals in C03 | console half of B8 | B8 contract |
| 7 | C7 Analytics dashboard (C02) | B13 | S2 |
| 8 | C8 Privacy notice + terms static page in `apps/legal/` | page half of B14 | C2 privacy notice |

## 1.1 — UX revamp and data pack (approved 13 Dec)

Spec and acceptance criteria: `docs/UX_REVAMP_1_1.md` §15. Fast path §18 applies (13 Dec). Every U step ends with emulator screenshots (hi + en) shown to the founder **before** it is merged.

### app — Claude Code — `track/app`

| Order | Step | Notes |
|---|---|---|
| 1 | U1 Remove developer options from release builds |  |
| 2 | D0 data.gov.in probe + dataset notes |  |
| 3 | S3 Shared models 1.1 (`packages/shared`, pre-approved) |  |
| 4 | U2 App design system 1.1 (pastel) | mock the §3.2 colours in `apps/mobile` until C9 merges |
| 5 | U3 Tabs, bottom bar, hamburger, bell | needs S3 |
| 6 | D1 Home doc 1.1 (homeBuilder) |  |
| 7 | U4 Home crop carousel |  |
| 8 | U5 Crop detail redesign |  |
| 9 | U6 Place search screen + About-you/Profile switch | sample places data until D2 merges |
| 10 | D2 Places build script + KV + routes | one KV key per state (§18) |
| 11 | D4 Mandi pan-India import + roll-up + backfill script | 5 years, one row per series (§18) |
| 12 | D5 Forecast + projection + API |  |
| 13 | U7 Mandi pan-India + Crop price screen |  |
| 14 | D6 Suggestions, health score and earnings in homeBuilder |  |
| 15 | U8 Projection screen + suggestions UI |  |
| 16 | U9 Seva grid + land requests + My actual costs |  |
| 17 | U10 Profile 1.1 |  |
| 18 | U11 Hindi voice button |  |
| 19 | D7 Rain and soil-moisture context (optional) |  |
| 20 | D3 GPS → village (OSM) | postponed to last (§18) |

### console — Google Antigravity — `track/console`

| Order | Step | Notes |
|---|---|---|
| 1 | C9 Pastel tokens (`packages/tokens`, Tailwind preset, contrast test) | the app's U2 needs it; merge early |
| 2 | C10 Content 1.1 (commodities, MSP, costs, stateDefaultRegion, LGD codes, thresholds, FAQ) | Zod schemas come from S3 |
| 3 | C11 Console: land requests + data health | after S3 |

## Merge order that avoids waiting

Saturday: merge S0b, then S1 as soon as they are done (the console uses the shared models), then C1, C2, A1, S2 as they finish. After that, merge any finished step from either track. Changes to `packages/shared` always merge before the console screens that use them.

## Phase 2 (approved 18 Dec 2026) — one release, 0.3.0

Spec: `docs/PHASE_2_SPEC.md`; order, pilot regions and pacing: `docs/PHASE_2_ROADMAP.md`. The founder gave the console lane to the app agent (14 Dec), so the **app** agent (Claude Code) owns every step below unless the founder reassigns console steps to Antigravity. `ml/` is in the app lane. Steps merge to `main` one by one; testers get nothing new until step 44 builds 0.3.0.

| Order | Step | Notes |
|---|---|---|
| 1 | S4 Docs and shared models for Phase 2 | founder OK given (18 Dec); shared and docs in separate commits |
| 2 | P0 Pilot regions + D1 write budget | content `pilotRegions.json`; mandi import, live top-up, history limited to pilot districts |
| 3 | A19 Button routing bug | needs the founder's button list |
| 4 | A20 Weather and risk on Crop and Plot detail | |
| 5 | D8 Place coordinates | |
| 6 | A21 Map search bar | |
| 7 | C12a Wave 1 crop content (MP, Rajasthan) | PLACEHOLDER |
| 8 | A37a Marathi | native speaker check before Wave 2 goes live |
| 9 | C12b Wave 2 crop content | PLACEHOLDER |
| 10 | D9 Data probes | |
| 11 | M1 Feature pipelines (pilot districts only) | Python in `ml/` |
| 12 | M2 Baseline models | |
| 13 | M5 Shared evaluator + parity | |
| 14 | B15 Engine 2.0 | |
| 15 | M6 Models in the Worker | |
| 16 | M3 First trained model | founder approves before it replaces the baseline |
| 17 | K1 ML console page | |
| 18 | M7 Models on the phone | |
| 19 | M8 Monitoring | |
| 20 | C12c Combo content | PLACEHOLDER |
| 21 | M4 Combo and layout engine | |
| 22 | A22 Plan screens 2.0 | |
| 23 | A23 Layout + Start season with combos | |
| 24 | A24 Logs | |
| 25 | A34 Edit boundary + crop variety | |
| 26 | A25 + B16 Plan next season | |
| 27 | A26 Organic toolkit | |
| 28 | B17 Bookings API | |
| 29 | A27 Booking for farmers | |
| 30 | A28 Partner mode | |
| 31 | A29 + C16–C19 Setup projects and console dispatch | |
| 32 | A30 UPI pay | |
| 33 | B18 Marketplace API | |
| 34 | A31 Sell my produce, byproducts, buyers | |
| 35 | A32 Export section | |
| 36 | B19 + A33 Land listings | no uploads (D15) |
| 37 | A35 Policy and nominee | |
| 38 | A36 Field agent mode | |
| 39 | A37b Punjabi and Gujarati | native speaker check |
| 40 | B20 + A38 Razorpay premium | built switched off until the founder gives the premium list and test keys |
| 41 | K2–K8 Remaining console pages | |
| 42 | A37c Telugu, Kannada, Malayalam, Assamese | native speaker check |
| 43 | C12d Wave 4 crop content | PLACEHOLDER |
| 44 | R0.3.0 Release | full checks, phones APK 0.3.0 |
