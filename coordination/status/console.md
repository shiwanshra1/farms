# Status — console track (Google Antigravity)

Only the console agent edits this file.

## Steps
(Tick a step here only when every acceptance criterion passes. Write how you verified each one.)

- [x] C1 — Reviewed `packages/tokens` against `docs/PRD.md` §12, added `onWeather`/`successSoft`/`onSuccess`/`consoleChart` (`colors.ts`), `consoleFontFamily` (`typography.ts`), and `success`/extended semantic roles (`tailwind-preset.ts`), created Tailwind v4 theme `packages/tokens/src/console.css` exported at `@anvaddya/tokens/console.css`, and added Vitest suite (`packages/tokens/test/tokens.test.ts`).
  Verified 12 Dec: `pnpm typecheck` passes across all 4 packages, `pnpm lint` clean, `pnpm test` passes 21/21 tests (8/8 in `@anvaddya/tokens` covering PRD §12 brand roles, WCAG AA ≥ 4.5:1 contrast, TS↔CSS parity, and mobile preset), and `pnpm check:lane` passes.
- [x] C2 — Created `packages/content/data/` JSON dataset for launch districts Ballia (`UP`), Karnal (`HR`), Nagpur (`MH`) and Northeast hills (`agroRegions.json`, `districts.json`, `districtSoil.json`, 20 crops in `crops.json`, regional variants + contiguous stages in `variants.json`, 20 templates in `careTemplates.json`, 7 threat playbooks in `playbooks.json`, `thresholds.json`, `riskCalendar.json`, central + UP/HR/MH `schemes.json`, `privacyNotice.json` v `2026-12-v1` hi/en, `mandiPlaceholders.json`), `@anvaddya/content` package exports, and `packages/content/test/content.test.ts`. Every agronomic number, cost, yield, threshold, risk probability, and LGD code is marked `PLACEHOLDER`.
  Verified 12 Dec: `pnpm typecheck` passes across all 5 packages, `pnpm lint` clean, `pnpm test` passes 29/29 tests (8/8 in `@anvaddya/content` validating 20 crops, contiguous stages, `costPerAcreRs` integer rupees, `waterSource` `canal|tubewell|borewell|pond|rainfed`, state codes `UP`/`HR`/`MH`, 7 threat playbooks, 3 launch districts, central+state schemes, and privacy notice v1 hi/en), and `pnpm check:lane` passes.
- [ ] C3
- [ ] C4
- [ ] C5
- [ ] C6
- [ ] C7
- [ ] C8

## Requests to other tracks
- **To `app` (`packages/shared` S1 / B3):** `packages/content/data/` follows the founder's updated models: `costPerAcreRs` (integer rupees) instead of `costPerAcrePaise`, `waterSources` = `canal | tubewell | borewell | pond | rainfed` (on `crops.json` `supportedWaterSources`), and plain state codes (`UP`, `HR`, `MH`). Please update `packages/shared/src/content/index.ts` (and `contentBundle` in B3) to accept those plus `thresholds.json`, `districtSoil.json`, `privacyNotice.json`, `mandiPlaceholders.json`, `districts` (`localLandUnit`, `lgdCode`), `schemes` (`kharifDeadline`, `rabiDeadline`, `documentsNeeded`, `eligibilitySummary`), and optional `_placeholderNote`.
- **To `app` (S1):** C3 (console shell + C01 login) needs S1 roles/auth models in `packages/shared` merged to `main` first.

## Proposed decisions
- Expose the console's Tailwind 4 theme as `@anvaddya/tokens/console.css` (`:root` shadcn/ui CSS variables + `@theme` brand/typography/radius/shadow tokens + `@theme inline` utility bridges) alongside the existing Tailwind 3 mobile preset (`@anvaddya/tokens/tailwind-preset`).
- Added a 5-colour `consoleChart` series (`leaf[600]`, `sky[600]`, `turmeric[500]`, `soil[500]`, `leaf[400]`) in `packages/tokens` so C02 analytics charts use only approved palette colours.
- Use readable district IDs `up-ballia`, `hr-karnal`, `mh-nagpur` in `districts.json` / `riskCalendar.json` / `districtSoil.json` with `lgdCode: "PLACEHOLDER — founder to verify"` so LGD codes are not guessed before verification.
- Include `packages/content/data/mandiPlaceholders.json` (integer `Rs/qtl`) so B5 recommendation margin calculations have bundle placeholders until B9 (`data.gov.in`) populates D1.

## Hand-off notes
- 2026-12-12: Completed C1 (`packages/tokens` review, Tailwind 4 `console.css` theme, WCAG AA & TS/CSS parity tests).
- 2026-12-12: Completed C2 (`packages/content/data/` with 20 crops, variants/stages, 20 care templates, 7 playbooks, thresholds, risk calendars for Ballia UP / Karnal HR / Nagpur MH, central+state schemes, privacy notice `2026-12-v1` hi/en, district→soil table, mandi placeholders, and 8 Zod/integrity tests).
- Next step: C3 (console shell + C01 login). Blocked on S1 (`packages/shared` roles/models) merging to `main` unless mocked inside `apps/console`.
