# AGENTS.md — instructions for the coding agent

You are building **Anvaddya Farms**, an Android app for Indian farmers plus a web admin console. The founder (Shiwansh) builds solo, part-time, with no credit card. These rules apply to every task in this repository.

**Two agents work here at the same time, each in its own folder (git worktree), its own branch and its own lane of folders.** Find your lane in the section "Two agents: who owns what" at the bottom before you do anything.
- **Claude Code** reads `CLAUDE.md` (which imports this file). It is the **app** agent: the Android app **and** the API, Firebase and shared models.
- **Google Antigravity** reads this file plus `.agents/rules/lane.md`. It is the **console** agent.

## Read first, every session
1. `docs/PRD.md` — what to build (features, screens, buttons, rules).
2. `docs/TRD.md` — how to build it (stack, versions, data model, APIs, security, limits).
3. `docs/BUILD_PLAN.md` — the ordered steps. Work on the **first unchecked step** unless the founder says otherwise.
4. `docs/decisions.md` — decisions taken so far (founder-owned; propose new ones in your status file).
5. `coordination/STEPS.md` — which steps are yours, in order. Do only steps assigned to your track.
6. `coordination/status/<your-track>.md` — your own progress and hand-off notes from your last session.

## Non-negotiable rules
- **Build the current phase only:** Phase 2, from `docs/PHASE_2_SPEC.md` and `docs/PHASE_2_ROADMAP.md` (approved 18 Dec 2026; they win over PRD §4A and TRD §1A). Features the spec keeps for later (Crop Doctor, photos and uploads, the assistant, outside India and the other Part L items) get only their Coming soon screen. If a step seems to need a later-phase piece, stop and ask.
- **Speed matters:** the founder wants the base app in 3 days. Prefer the simplest thing that meets the acceptance criteria; no speculative abstractions; skip polish not listed in the step.
- **No paid services, no credit card.** Only Firebase Spark and Cloudflare Free. Never add Cloud Functions, Firebase Storage, Firebase Phone Auth, Google Maps, Mapbox paid, or any API that needs billing. If a task seems to need one, stop and ask.
- **TypeScript strict everywhere.** No `any` without a comment saying why. Shared types come from Zod schemas in `packages/shared`; never redefine a model in an app.
- **Respect the free limits** in TRD §1 and §7.3. Before adding a Firestore listener or query, state its read cost in the PR description. The Today screen must stay at one document read.
- **Personal data stays in Firestore (asia-south1).** Never put names, phones, emails or plot coordinates in KV, D1, logs, Sentry or PostHog. Hash phones in D1.
- **Every user-facing string goes through i18n.** Common strings live in `packages/i18n` (console lane). Each app keeps its own strings in its own folder (`apps/mobile/src/i18n/{en,hi}.ts`, `apps/console/src/i18n/{en,hi}.ts`, email and WhatsApp texts in `apps/api/src/i18n/`), registered as an i18next namespace. Add every key to `en` and `hi`. No hard-coded text in components.
- **Accessibility:** tap targets ≥ 56 dp, icon + word on buttons, a speaker button on every card, colour is never the only signal.
- **Privacy by design:** no data collection screen ships without its consent purpose; optional purposes default to off; every new collection of personal data must be added to the PRD §10 table and the export/erasure code.
- **Security rules first:** any new collection or field gets rules and rules tests in the same change.
- **Secrets** (including `RESEND_API_KEY`, the Firebase service account and WhatsApp tokens) only in Wrangler secrets or local `.dev.vars`/`.env` files (git-ignored). Never in the app bundle, never committed, never printed in logs.
- **Use pinned versions** from TRD §3. Install Expo packages with `npx expo install`. pnpm with `node-linker=hoisted`. TypeScript 5.9.3.
- **The app needs an Expo dev build** (React Native Firebase). Do not try to make it work in Expo Go.
- **Do not invent agronomy.** Crop values, risk windows, scheme rules and thresholds come from content the founder enters. Seed files use obvious placeholders marked `// PLACEHOLDER — founder to verify`.
- **Coming soon features** (Crop Doctor, photos/uploads, assistant, partner app, drones, payment gateway, abroad) get only the Coming soon screen. Do not build their back ends.

## How to work
- Work on your track branch (`track/app` or `track/console`) in your own worktree. One build-plan step at a time; commit messages start with the step id, e.g. `A5: mark land screen`. Stop after each step so the founder can merge it.
- Before each step run `git fetch origin && git merge origin/main` so you build on the latest merged work.
- Before coding a step: restate its acceptance criteria, list files you will touch, note read/write costs.
- After coding: run `pnpm typecheck && pnpm lint && pnpm test` (and `pnpm test:rules` if rules changed). Fix failures before saying a step is done. Then run `pnpm check:lane` and fix any file outside your lane. Tick the step in **your** `coordination/status/<track>.md` (never in `docs/BUILD_PLAN.md`) only when every acceptance criterion passes, and say how you verified each one.
- Prefer pure functions in `packages/shared` for logic (care tasks, risk, recommendation, geo, formatting) with unit tests; keep UI thin.
- Use the Firebase emulator suite for local development and tests; never test against production data.
- If something in the docs is wrong or contradictory, stop, explain, propose a fix, and update the doc after the founder agrees.

## Commands (create these scripts in step S0)
| Command | Does |
|---|---|
| `pnpm dev:mobile` | Start Expo dev server for the dev build |
| `pnpm dev:console` | Next.js dev server |
| `pnpm dev:api` | `wrangler dev` with local KV/D1 |
| `pnpm emulators` | Firebase Auth + Firestore emulators |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm test:rules` | Quality gates |
| `pnpm content:publish` | Validate and publish the content bundle to KV |
| `pnpm seed` | Load placeholder content + demo farmers into the emulator |
| `pnpm bundle:build` | Build the content bundle locally |

## Style
- Functional React components, hooks, no class components.
- Feature folders: `src/features/<feature>/{components,hooks,api.ts,types.ts}`.
- Zod-validate every network boundary (Worker request/response, Firestore reads of external data).
- Dates as ISO `YYYY-MM-DD` for calendar days; Firestore `Timestamp` for moments; all display in IST via `date-fns`.
- Money in integer rupees; format with Indian grouping (`₹1,25,000`).
- Design tokens only from `packages/tokens`; no ad-hoc hex colours.

## Definition of done (every step)
- Acceptance criteria in `BUILD_PLAN.md` pass and are demonstrated.
- Typecheck, lint, unit and rules tests pass.
- New strings exist in `en` and `hi`.
- Read/write cost noted; no new listeners on lists.
- Personal data added to export and erasure if any was introduced.
- New decisions proposed under "Proposed decisions" in your status file.
- `pnpm check:lane` passes.

## Two agents: who owns what

The founder (Shiwansh) is the orchestrator. Each agent works only in its own lane. `pnpm check:lane` and CI enforce it; the machine-readable version is `coordination/lanes.json`.

| Track | Agent | Branch | Worktree folder | Owns (may edit) |
|---|---|---|---|---|
| **app** | Claude Code | `track/app` | `farms-claude` | `apps/mobile/`, `apps/api/`, `packages/server/`, `firebase/`, `coordination/status/app.md` |
| **console** | Google Antigravity | `track/console` | `farms-antigravity` | `apps/console/`, `apps/legal/`, `packages/content/`, `packages/tokens/`, `packages/i18n/`, `coordination/status/console.md` |

**Founder-gated (no agent edits these unless the founder says so in the chat for this step):** `packages/shared/` (data models and API contracts), root config (`package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.npmrc`, `.gitignore`), `docs/`, `coordination/STEPS.md`, `coordination/lanes.json`, `AGENTS.md`, `CLAUDE.md`, `.agents/`, `scripts/`, `.github/`.
- The **app** agent (Claude Code) is the one that makes `packages/shared` and root-config changes, and only after the founder says OK. Steps S0b, S1 and S2 are pre-approved for it. `pnpm check:lane` prints a warning for these files so the founder checks them before merging.
- `pnpm-lock.yaml` may change on any track when a dependency is added. On a merge conflict in it, take `main`'s version and run `pnpm install`.

### Rules that keep the two agents out of each other's way
1. **Never edit a file outside your lane.** If you need something there (a new type, a token, an API route, a string), stop and write it under "Requests to other tracks" in your status file, then tell the founder in one line. Mock what you need inside your own lane until it is merged.
2. **Contracts first.** API request/response schemas live in `packages/shared/src/api.ts`. The app agent adds or changes a schema there (with founder OK), it gets merged to `main`, and only then does the console use it.
3. **Do only your own steps,** in the order listed in `coordination/STEPS.md`. Never start a step owned by another track, even if it looks unstarted.
4. **One step, then stop.** Finish one step, run the checks, tick it in your status file, commit, push your track branch (`git push origin track/<name>`), and stop. The founder merges it into `main`.
5. **Pull `main` before every step** (`git fetch origin && git merge origin/main`), then `pnpm install` if `pnpm-lock.yaml` changed, then `pnpm typecheck`.
6. **Hand-off notes:** at the end of a session, add 3–5 lines at the bottom of your own status file (what was done, what is next, anything blocked).
7. **Ports** so three dev servers can run at once: mobile Metro `8081`, console `3000`, api `8787`, Firebase emulators on their defaults (only the app agent starts them; the console connects to them).
