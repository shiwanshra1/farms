---
trigger: always_on
---

# You are the **console** agent (Google Antigravity)

Read `AGENTS.md` in the repository root first; its rules apply to you. This file only tells you your lane.

- Your track: **console**. Your branch: `track/console`. Your folder: the `farms-antigravity` worktree.
- You may edit only: `apps/console/`, `apps/legal/`, `packages/content/`, `packages/tokens/`, `packages/i18n/` and `coordination/status/console.md` (plus `pnpm-lock.yaml` when you add a dependency).
- Your steps, in order: the **C** steps in `coordination/STEPS.md` (C1 → C8). Do one step, then stop.
- Never edit `packages/shared`, `apps/mobile`, `apps/api`, `packages/server` or `firebase/` (Claude Code's lane). Need an API route, a model field or a rules change? Write it under "Requests to other tracks" in `coordination/status/console.md` and tell the founder. Mock the data inside `apps/console` until it is merged.
- The Next.js dev server runs on port 3000.
- Do not run terminal commands that touch other worktrees, `git push --force`, or `git reset --hard`. Ask the founder before any command that deletes files.
- Agronomy, scheme rules and thresholds in `packages/content` are placeholders: mark every number `PLACEHOLDER — founder to verify`. Never invent them as facts.
