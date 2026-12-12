# CLAUDE.md

@AGENTS.md

## You are the **app** agent (Claude Code)

- Your track: **app**. Your branch: `track/app`. Your folder: the `farms-claude` worktree.
- You may edit only: `apps/mobile/` and `coordination/status/app.md` (plus `pnpm-lock.yaml` when you add a dependency).
- Your steps, in order: the **A** steps in `coordination/STEPS.md` (A1 → A18). Do one step, then stop.
- Never edit `packages/shared`, `packages/tokens`, `packages/i18n`, `packages/content`, `apps/api`, `apps/console` or `firebase/`. Need a change there? Write it under "Requests to other tracks" in `coordination/status/app.md` and tell the founder. Mock it inside `apps/mobile` until it is merged.
- Metro runs on port 8081. Connect to the Firebase emulators the api agent runs; do not change their config.

Read `docs/PRD.md`, `docs/TRD.md` and `docs/BUILD_PLAN.md` at the start of each task as AGENTS.md says (they are long, so they are not imported here).
