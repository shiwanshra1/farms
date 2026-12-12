# Anvaddya Farms

Android app for Indian farmers plus a web admin console. Phase 1 base app target: Tuesday 15 December 2026.

**New here? Read [`START_HERE.md`](START_HERE.md).** It explains how three coding agents (Claude Code, OpenAI Codex, Google Antigravity) work in parallel without touching each other's files.

| Path | What |
|---|---|
| `AGENTS.md`, `CLAUDE.md`, `.agents/rules/lane.md` | Rules for the coding agents and each agent's lane |
| `coordination/STEPS.md` | Who owns which build step, in order |
| `coordination/status/` | Each agent's progress and hand-off notes |
| `docs/` | PRD, TRD, build plan, decisions |
| `apps/mobile` · `apps/api` · `apps/console` · `apps/legal` | Expo app · Cloudflare Worker · Next.js console · privacy and terms page |
| `packages/shared` · `server` · `tokens` · `i18n` · `content` | Models and contracts · Worker helpers · design tokens · strings · content data |
| `scripts/` | Worktree setup, sync, lane check |

Secrets never go in this repo. See the examples in `apps/*/.env.example` and `apps/api/.dev.vars.example`.
