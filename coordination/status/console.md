# Status — console track (Google Antigravity)

Only the console agent edits this file.

## Steps
(Tick a step here only when every acceptance criterion passes. Write how you verified each one.)

- [x] C1 — Reviewed `packages/tokens` against `docs/PRD.md` §12, added `onWeather`/`successSoft`/`onSuccess`/`consoleChart` (`colors.ts`), `consoleFontFamily` (`typography.ts`), and `success`/extended semantic roles (`tailwind-preset.ts`), created Tailwind v4 theme `packages/tokens/src/console.css` exported at `@anvaddya/tokens/console.css`, and added Vitest suite (`packages/tokens/test/tokens.test.ts`).
  Verified 12 Dec: `pnpm typecheck` passes across all 4 packages, `pnpm lint` clean, `pnpm test` passes 21/21 tests (8/8 in `@anvaddya/tokens` covering PRD §12 brand roles, WCAG AA ≥ 4.5:1 contrast, TS↔CSS parity, and mobile preset), and `pnpm check:lane` passes.
- [x] C2 — Created `packages/content/data/` JSON dataset for launch districts Ballia (`UP`), Karnal (`HR`), Nagpur (`MH`) and Northeast hills (`agroRegions.json`, `districts.json`, `districtSoil.json`, 20 crops in `crops.json`, regional variants + contiguous stages in `variants.json`, 20 templates in `careTemplates.json`, 7 threat playbooks in `playbooks.json`, `thresholds.json`, `riskCalendar.json`, central + UP/HR/MH `schemes.json`, `privacyNotice.json` v `2026-12-v1` hi/en, `mandiPlaceholders.json`), `@anvaddya/content` package exports, and `packages/content/test/content.test.ts` validated against S1 `@anvaddya/shared` `contentBundle` schemas. Every agronomic number, cost, yield, threshold, risk probability, and LGD code is marked `PLACEHOLDER`.
  Verified 12 Dec: `pnpm typecheck` passes across all 5 packages, `pnpm lint` clean, `pnpm test` passes 66/66 tests (9 in `@anvaddya/content` incl. S1 `contentBundle`, 45 in `@anvaddya/shared`, 8 in `@anvaddya/tokens`, 4 in `@anvaddya/server`), and `pnpm check:lane` passes.
- [x] C3 — Built `apps/console` Next.js 16.5 static export (`output: 'export'`) with Tailwind 4 (`@anvaddya/tokens/console.css`), shadcn/ui primitives (`button`, `badge`, `card`, `input`), Firebase JS Auth + `RoleGuard` (`admin` / `zone_manager` only; others see "No access"), `ConsoleShell` (zone picker, global search, `en`/`hi` toggle, Phase 1 routes `/dashboard`, `/approvals`, `/farmers`, `/farmers/detail`), `C01` `/login`, and all 21 later-phase sidebar links greyed with `Soon` badges opening static `/coming-soon/[feature]` pages.
  Verified 12 Dec: `pnpm --filter @anvaddya/console build` generated all 29/29 static pages; `pnpm typecheck` passes across all 6 packages; `pnpm lint` clean; `pnpm test` passes 71/71 tests (5/5 in `@anvaddya/console` covering role guard `admin`/`zone_manager`/`farmer`/`agent`/unassigned, all 21 Coming soon slugs, and `en`/`hi` parity); `pnpm check:lane` passes.
- [x] C4 — Implemented `C05` Farmers list (`/farmers` with `@tanstack/react-table` 9.3, 25-row pagination, state/district/village/last-active/zone/search filters), Add farmer panel (`agent_verbal` consent + note, 18+ confirmation, `phoneIndex` prep), CSV import with validation report, 20-row launch demo CSV ([farmers-demo.csv](packages/content/demo/farmers-demo.csv) across Ballia UP, Karnal HR, Nagpur MH), and `C06` Farmer 360 page (`/farmers/detail?id=` with profile, consents, plots, crop plans, recommendations, and service requests with editable status). Includes local demo-store fallback when Firebase web keys are absent.
  Verified 12 Dec: `pnpm --filter @anvaddya/console build` passed (29/29 static pages); `pnpm typecheck` passes across all 6 packages; `pnpm lint` clean; `pnpm test` passes 76/76 tests (10/10 in `@anvaddya/console` incl. 20-row CSV validation, `phoneIndex` entries, duplicate/under-18/non-verbal rejections, filters, and service request status update); `pnpm check:lane` passes.
- [ ] C5
- [ ] C6
- [ ] C7
- [ ] C8

## Requests to other tracks
- **To `app` (`packages/shared` B3):** C2 data matches S1 `contentBundle` (`costPerAcreRs`, `waterSource`, `localUnit`, `Thresholds`). In B3, please extend `contentBundle` (or validate alongside it) for `thresholds.json`, `districtSoil.json`, `privacyNotice.json`, `mandiPlaceholders.json`, `crops.supportedWaterSources`, `districts` (`localLandUnit`, `lgdCode`), `schemes` (`kharifDeadline`, `rabiDeadline`, `documentsNeeded`, `eligibilitySummary`), and optional `_placeholderNote`.
- **To `app` (S2 / B1 / B12):** C4 (`C05` add farmer & CSV import) writes `farmers/{id}`, `consents/{id}`, and `phoneIndex/{e164}` (`farmerId` set, `uid` unset). Since TRD §8 marks `phoneIndex` Worker-only, please either allow staff `create` on `phoneIndex` when `uid` is absent in S2 rules or expose batch `POST /v1/farmers` in Worker so WhatsApp verification attaches cleanly in B12.

## Proposed decisions
- Expose the console's Tailwind 4 theme as `@anvaddya/tokens/console.css` (`:root` shadcn/ui CSS variables + `@theme` brand/typography/radius/shadow tokens + `@theme inline` utility bridges) alongside the existing Tailwind 3 mobile preset (`@anvaddya/tokens/tailwind-preset`).
- Added a 5-colour `consoleChart` series (`leaf[600]`, `sky[600]`, `turmeric[500]`, `soil[500]`, `leaf[400]`) in `packages/tokens` so C02 analytics charts use only approved palette colours.
- Use readable district IDs `up-ballia`, `hr-karnal`, `mh-nagpur` in `districts.json` / `riskCalendar.json` / `districtSoil.json` with `lgdCode: "PLACEHOLDER — founder to verify"` so LGD codes are not guessed before verification.
- Include `packages/content/data/mandiPlaceholders.json` (integer `Rs/qtl`) so B5 recommendation margin calculations have bundle placeholders until B9 (`data.gov.in`) populates D1.
- In `apps/console` (`output: 'export'`), use `/farmers/detail?id=<farmerId>` for dynamic farmer 360 views and `generateStaticParams()` for `/coming-soon/[feature]` so static export works on Cloudflare Pages without dynamic server rendering; use system/CSS `Noto Sans` stack instead of build-time Google Font fetch so offline/CI builds stay deterministic.

## Hand-off notes
- 2026-12-12: Completed C1 (`packages/tokens` review, Tailwind 4 `console.css` theme, WCAG AA & TS/CSS parity tests).
- 2026-12-12: Completed C2 (`packages/content/data/` with 20 crops, variants/stages, 20 care templates, 7 playbooks, thresholds, risk calendars for Ballia UP / Karnal HR / Nagpur MH, central+state schemes, privacy notice `2026-12-v1` hi/en, district→soil table, mandi placeholders, and 9 Zod/integrity tests).
- 2026-12-12: Completed C3 (`apps/console` Next.js 16 static export shell, C01 login, `admin`/`zone_manager` role guard, `en`/`hi` i18n, 21 greyed `Soon` sidebar routes). Note: live `apps/console/.env.local` Firebase web keys are not set yet (C01 displays a setup notice; build & tests pass).
- 2026-12-12: Completed C4 (`C05` farmers list/add/CSV import, `C06` farmer detail with editable service request status, and 20-row launch demo CSV). Next step: C5 (recommendation approval queue).
