# Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-12 | Firebase Spark + Cloudflare Free, no credit card | Founder has no card; ₹0 running cost until ~3,000 daily farmers |
| 2026-12-12 | Google login primary, WhatsApp reverse-OTP login, one linked account | Free; Firebase phone auth is not on Spark |
| 2026-12-12 | Multi-state India from day one | Founder's requirement |
| 2026-12-12 | Build in phases; Phase 1 = founder's 16 selected features + Request a service form | Base app by Tue 15 Dec |
| 2026-12-12 | Bookings, setup, drones, farmhouse etc. handled by a GPS-tagged form emailed via Resend; team handles offline | Ship fast; automate when users grow |
| 2026-12-12 | All later features visible as "Coming soon" in app and console | Show the full vision |
| 2026-12-12 | Work split: Codex on Track B, Claude Code on Track A (suggested) | Founder has both; no Max plan |
| 2026-12-12 | Three agents in parallel: Claude Code = app, Codex = api (Worker, Firebase, shared models), Antigravity = console (console, content data, tokens, legal page); one git worktree and track branch each; lanes enforced by `pnpm check:lane` in CI | Build faster without agents overwriting each other |
| 2026-12-12 | `packages/shared` changes need the founder's OK; Codex makes them | Shared models are where clashes happen |
| 2026-12-12 | Codex dropped (ChatGPT Go too limited). Two agents: Claude Code = app + API + Firebase + shared models on `track/app`; Antigravity = console track. No VS Code: Claude Code runs from the Claude desktop app | Founder's choice; simpler |
