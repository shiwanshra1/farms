# CLAUDE.md

@AGENTS.md

## You are the **app** agent (Claude Code): app + API

- Your track: **app**. Your branch: `track/app`. Your folder: the `farms-claude` worktree.
- You may edit only: `apps/mobile/`, `apps/api/`, `packages/server/`, `firebase/` and `coordination/status/app.md` (plus `pnpm-lock.yaml` when you add a dependency).
- `packages/shared` and root config: only in S0b, S1, S2, or when the founder says OK for that change. Make shared changes their own commit so they can be merged first.
- Your steps, in order: the **app** list in `coordination/STEPS.md` (S, A and B steps mixed in one order). Do one step, then stop.
- Never edit `packages/tokens`, `packages/i18n`, `packages/content`, `apps/console` or `apps/legal` (the console agent's lane). Need a change there? Write it under "Requests to other tracks" in `coordination/status/app.md` and tell the founder. Mock it inside `apps/mobile` until it is merged.
- Ports: Metro 8081, `wrangler dev` 8787. You own the Firebase emulator config and start the emulators.

Read `docs/PRD.md`, `docs/TRD.md` and `docs/BUILD_PLAN.md` at the start of each task as AGENTS.md says (they are long, so they are not imported here).
