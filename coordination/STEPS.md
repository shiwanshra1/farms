# Step assignments (founder-owned)

Every step from `docs/BUILD_PLAN.md` has exactly one owner, so no two agents ever take the same work. Agents read this file but never edit it; they tick progress in their own file in `coordination/status/`. Acceptance criteria are in `docs/BUILD_PLAN.md` (C steps reuse the AC of the B step they came from).

**Already done by setup (12 Dec):** monorepo skeleton from the draft (pnpm + Turborepo + TypeScript, `packages/shared`, `server`, `tokens`, `i18n` drafts, 9 passing tests), CI, lane check, worktree scripts, env examples.

## app — Claude Code — branch `track/app`

| Order | Step | Needs first |
|---|---|---|
| 1 | A1 Expo dev build | — (can start now) |
| 2 | A2 Design system | A1 |
| 3 | A3 i18n + F01 Language + F02 Consent + F03 Google sign-in | S1 merged |
| 4 | A4 F04 About you | S2 merged |
| 5 | A5 F05 Mark land | A4 |
| 6 | A6 F06 Soil + F07 Water + F08 History + F09 Alerts | C2 content merged (soil table); mock until then |
| 7 | A7 F13 Plots + F14 Plot detail | A5 |
| 8 | A8 F15 Plan + F16 Compare + F17 Start season | B5 contract in `packages/shared/src/api.ts`; mock until merged |
| 9 | A9 F18 Add crop + F19 Timeline + F20 Care plan | S1 (`care.computeTasks`) |
| 10 | A10 Stage alerts | A9 |
| 11 | A11 F10 Today + F11 Alert + F12 Weather | B10 contract (`home` doc shape) |
| 12 | A12 F31 Mandi + F32 Trend | B9 contract |
| 13 | A13 F34 Schemes + F35 Insurance | C2 content |
| 14 | A14 F24 Seva grid + F25 Request a service | B11 contract |
| 15 | A15 WhatsApp login + linking | B12 contract |
| 16 | A16 Profile, privacy, contact, every Coming soon entry | — |
| 17 | A17 Offline and performance pass | — |
| 18 | A18 APK | everything above |

## api — OpenAI Codex — branch `track/api`

S0–S2 are the foundation. The api agent may edit `packages/shared` and root config in these three steps without asking again; after S2 it asks the founder first each time.

| Order | Step | Needs first |
|---|---|---|
| 1 | S0b Finish monorepo: ESLint + Prettier config, root scripts from AGENTS.md (`dev:*`, `emulators`, `test:rules`, `seed`, `content:publish`, `bundle:build`) wired to placeholder scripts | — (can start now) |
| 2 | S1 Shared models (Phase 1 collections) | S0b |
| 3 | S2 Firebase rules + emulators + seed | S1 |
| 4 | B1 Worker skeleton | S1 |
| 5 | B2 Auth bootstrap + roles | B1 |
| 6 | B3 Content **validation, `pnpm content:publish`, `GET /v1/content/bundle`** (the JSON data itself is C2) | S1; C2 for real data |
| 7 | B5 Recommendation engine + plan routes (incl. approve → push) | S1, B3 |
| 8 | B9 Mandi import + `GET /v1/mandi`, `/v1/mandi/trend` | B1 |
| 9 | B11 Service request email (Resend) | B1 |
| 10 | B8 Weather scan + risk events + alertSender (API side; the console screen is C6) | B1 |
| 11 | B10 Home builder | B5, B8, B9 |
| 12 | B12 WhatsApp webhook, login, alerts | B2 |
| 13 | B14 Hardening and deploy (rules, Worker, console + legal page to Pages) | everything |

## console — Google Antigravity — branch `track/console`

| Order | Step | Was | Needs first |
|---|---|---|---|
| 1 | C1 Design tokens: review `packages/tokens`, add the Tailwind 4 theme for the console, brand colours from `docs/PRD.md` | new | — (can start now) |
| 2 | C2 Content data: JSON in `packages/content/data/` for ~20 crops, stages, care templates, 7 threat playbooks, thresholds, risk calendars for launch districts, central + launch-state schemes, privacy notice v1 (hi/en), district → soil table. Every number `PLACEHOLDER` | data half of B3 | — (follow TRD shapes; Codex adds Zod validation in B3) |
| 3 | C3 Console shell + C01 login (Next.js static export, shadcn/ui, role guard, sidebar with all later pages greyed "Soon") | B4 | S1 (roles) |
| 4 | C4 Farmers list + add + CSV import + farmer page (and a 20-row demo CSV in `packages/content/demo/`) | B7 | S2 |
| 5 | C5 Approval queue for recommendations (C03) | B6 | B5 contract; mock until merged |
| 6 | C6 Risk alert approvals in C03 | console half of B8 | B8 contract |
| 7 | C7 Analytics dashboard (C02) | B13 | S2 |
| 8 | C8 Privacy notice + terms static page in `apps/legal/` | page half of B14 | C2 privacy notice |

## Merge order that avoids waiting

Saturday: merge S0b first, then S1 (everyone needs it), then A1, C1, C2, S2 as they finish. After that, merge any finished step from any track; contracts in `packages/shared` always merge before the screens that use them.
