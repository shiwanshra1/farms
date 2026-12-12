# Status — app track (Claude Code: app + API)

Only the app agent edits this file.

## Steps
(Tick a step here only when every acceptance criterion passes. Write how you verified each one.)

- [x] S0b — ESLint 10 + typescript-eslint flat config (`eslint.config.mjs`), Prettier `endOfLine: auto`, root scripts from AGENTS.md (unbuilt ones print which step wires them).
  Verified 12 Dec: `pnpm lint` clean over 33 files and flags a probe `any`; typecheck passes in all 4 packages; 13/13 tests pass; `pnpm dev:api`/`seed` print their placeholder; `pnpm check:lane` passes (founder-check warnings only for root files).
- [ ] S1
- [ ] A1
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

## Proposed decisions
(Anything the docs don't cover that you decided. The founder copies accepted ones into `docs/decisions.md`.)

## Hand-off notes
(3–5 lines at the end of each session: date, steps done, next step, blockers.)
