# START HERE — running Claude Code, Codex and Antigravity together

You (Shiwansh) are the orchestrator. Three AI agents build Anvaddya Farms at the same time. Each one gets **its own folder, its own branch and its own set of folders it may touch**, so they cannot overwrite each other. You merge their work into `main` one step at a time.

| Agent | Builds | Branch | Folder on your PC | Its steps |
|---|---|---|---|---|
| **Claude Code** (VS Code) | Farmer Android app (`apps/mobile`) | `track/app` | `C:\dev\farms-claude` | A1 → A18 |
| **OpenAI Codex** (VS Code) | Worker API, Firebase rules, shared models (`apps/api`, `packages/server`, `firebase`) | `track/api` | `C:\dev\farms-codex` | S0b, S1, S2, then B steps |
| **Google Antigravity** | Admin console, content data, design tokens, legal page (`apps/console`, `packages/content`, `packages/tokens`, `packages/i18n`) | `track/console` | `C:\dev\farms-antigravity` | C1 → C8 |

`packages/shared` (data models and API contracts) is yours: only Codex edits it, and only when you say OK. The full step list with owners is in [`coordination/STEPS.md`](coordination/STEPS.md).

---

## Step 1 — Install once (about 30 minutes)

1. **Git for Windows**: https://git-scm.com/download/win (keep the defaults).
2. **Node.js 22 LTS**: https://nodejs.org
3. **pnpm**: open PowerShell and run `corepack enable` then `corepack prepare pnpm@10.28.0 --activate`.
4. **VS Code** with two extensions: **Claude Code** (Anthropic) and **Codex** (OpenAI). Sign in to each.
5. **Antigravity**: https://antigravity.google (sign in with Google).
6. **Android Studio** (for the Android emulator and SDK; Claude needs it from step A1).
7. Tell Git your name once: `git config --global user.name "Shiwansh"` and `git config --global user.email "<your email>"`.

Use a folder **without spaces** such as `C:\dev`. Your Windows user folder has a space in it, and Android native builds often break on paths with spaces.

## Step 2 — Get the code and create the three agent folders (5 minutes)

In PowerShell:

```powershell
mkdir C:\dev
cd C:\dev
git clone https://github.com/shiwanshra1/farms.git
cd farms
pnpm install
powershell -ExecutionPolicy Bypass -File scripts\setup-worktrees.ps1
```

You now have four folders:
- `C:\dev\farms` — **yours**, always on `main`. You never let an agent work here. You use it to run the sync script.
- `C:\dev\farms-claude`, `C:\dev\farms-codex`, `C:\dev\farms-antigravity` — one per agent, each already on its own branch with packages installed.

## Step 3 — Open each folder in its tool

- **VS Code window 1**: File → Open Folder → `C:\dev\farms-claude` → open the Claude Code panel.
- **VS Code window 2**: File → New Window → Open Folder → `C:\dev\farms-codex` → open the Codex panel. Use Codex in **local** mode (working in this folder), not Codex Cloud.
- **Antigravity**: Open Folder → `C:\dev\farms-antigravity`. In its settings, keep terminal commands on "ask me first" (not auto-run), so it cannot run something risky without you.

Each tool reads its own instructions automatically: Claude reads `CLAUDE.md`, Codex reads `AGENTS.md`, Antigravity reads `AGENTS.md` plus `.agents/rules/lane.md`. Those files tell each agent which lane it is in.

## Step 4 — Give each agent its first prompt (all three can start right now)

**Claude Code** (in `farms-claude`):
> Read CLAUDE.md, AGENTS.md, coordination/STEPS.md and coordination/status/app.md. You are the app agent. Do step A1 only. Before coding, restate its acceptance criteria from docs/BUILD_PLAN.md and list the files you will create. When done, run the checks and `pnpm check:lane`, tick A1 in coordination/status/app.md, commit, push track/app, and stop.

**Codex** (in `farms-codex`):
> Read AGENTS.md, coordination/STEPS.md and coordination/status/api.md. You are the api agent. Do step S0b only. Before coding, restate its acceptance criteria and list the files you will create. When done, run the checks and `pnpm check:lane`, tick S0b in coordination/status/api.md, commit, push track/api, and stop.

**Antigravity** (in `farms-antigravity`):
> Read AGENTS.md, .agents/rules/lane.md, coordination/STEPS.md and coordination/status/console.md. You are the console agent. Do step C1 only. Before coding, restate what C1 needs and list the files you will create. When done, run the checks and `pnpm check:lane`, tick C1 in coordination/status/console.md, commit, push track/console, and stop.

**Every next step**, same prompt for any agent:
> Run `git fetch origin && git merge origin/main` and `pnpm install`. Then do your next unticked step from coordination/STEPS.md. Same rules: one step, restate the acceptance criteria first, run the checks and `pnpm check:lane`, tick it in your status file, commit, push your track branch, stop.

## Step 5 — The merge loop (you do this after each finished step)

1. **Open a pull request** for the branch that finished:
   - app: https://github.com/shiwanshra1/farms/compare/main...track/app
   - api: https://github.com/shiwanshra1/farms/compare/main...track/api
   - console: https://github.com/shiwanshra1/farms/compare/main...track/console
2. **Wait for the green tick.** CI runs typecheck, lint, tests and the **lane check**. A red lane check means the agent touched another agent's folder: tell it "Undo your changes outside your lane" and push again.
3. **Read the "Files changed" tab.** If you see `packages/shared` or root config files, make sure you agreed to that change.
4. Click **Merge pull request** with the option **Create a merge commit** (not "Squash" or "Rebase": those break long-lived track branches). Do **not** delete the branch afterwards. Tip: in GitHub → Settings → General → Pull Requests, untick "Allow squash merging" and "Allow rebase merging" once, so you can't pick the wrong one.
5. When the other agents are **between steps**, bring the new `main` into all three folders, from `C:\dev\farms`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\sync-all.ps1
   ```
   It skips a folder whose agent has uncommitted work, so run it again later for that one.
6. Give the agent its "next step" prompt.

Merge small and often, ideally after every step. Merge in the order in `coordination/STEPS.md` ("Merge order that avoids waiting"): S0b and S1 first on Saturday, because everyone uses the shared models.

## Step 6 — When something comes up

| Situation | What you do |
|---|---|
| An agent says it needs a change in another lane or in `packages/shared` | Copy its request to Codex (for shared models, API, rules) or Antigravity (tokens, content, strings): "Do this small change as its own commit, then stop." Merge it, sync, then tell the first agent to continue. |
| Merge conflict during sync | Tell that agent: "Resolve the merge conflict with main, keeping both sides' work, run the checks, commit and push." |
| Conflict only in `pnpm-lock.yaml` | Tell the agent: "Take main's pnpm-lock.yaml, run pnpm install, commit." |
| Agent wants a paid service, credit card, or to invent crop numbers | Say no. That's against `AGENTS.md`. |
| You start a new chat with an agent | It reads its status file's hand-off notes and continues. |

Never give the same step to two agents, and never let two agents work in the same folder.

## Step 7 — Accounts and keys only you can create

**Never paste a secret key into any agent chat or commit it.** Put it in the git-ignored file shown, or set it with `wrangler secret put NAME` from `apps/api`. The examples to copy are `apps/mobile/.env.example`, `apps/console/.env.example` and `apps/api/.dev.vars.example`. Each agent folder needs its own copy of the files it uses.

| Account | Do this | Where the values go | Needed by |
|---|---|---|---|
| **Firebase** (Spark, free) — https://console.firebase.google.com | Create project; Firestore in **asia-south1**; Authentication → enable Google; add Android app `in.anvaddya.app` with your debug SHA-1; add a Web app | `google-services.json` → `apps/mobile/` (git-ignored). Web config → `apps/console/.env.local`. Project settings → Service accounts → Generate key → put the email and private key in `apps/api/.dev.vars` and later `wrangler secret put FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`, then delete the downloaded JSON | Codex from B1, Claude from A3, Antigravity from C3 |
| **Google Sign-In** (same Google Cloud project) | OAuth consent screen; copy the **Web client ID** Firebase created | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `apps/mobile/.env` | Claude, A3 |
| **Meta WhatsApp Business** — https://developers.facebook.com — **start today, approval takes days** | Create app → add WhatsApp; use the free test number for now; create a permanent token (System User); set webhook later to `https://api.<your-domain>/v1/whatsapp/webhook` | `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (any random string you choose) as Wrangler secrets; `WHATSAPP_PHONE_NUMBER_ID` in `apps/api/.dev.vars`; business number in `EXPO_PUBLIC_WHATSAPP_NUMBER` | Codex B12, Claude A15 |
| **Cloudflare** (free) — https://dash.cloudflare.com | Sign up; add your domain; Workers & Pages → create a **KV namespace** and a **D1 database**; run `npx wrangler login` once on your PC | KV and D1 IDs go in `apps/api/wrangler.toml` (IDs are not secret) — give them to Codex in B1 | Codex B1 |
| **Resend** — https://resend.com | Create an API key; verify your sending domain (until then it only emails your own address, fine for now) | `wrangler secret put RESEND_API_KEY`; locally in `apps/api/.dev.vars`. `REQUEST_EMAIL_TO` = your inbox | Codex B11 |
| **data.gov.in** — https://data.gov.in | Register, copy your API key | `DATA_GOV_IN_API_KEY` (Wrangler secret) | Codex B9 |
| **Esri ArcGIS Location Platform** — https://location.arcgis.com | Sign up; check no card is asked; create an API key for basemaps | `EXPO_PUBLIC_ESRI_API_KEY`, `NEXT_PUBLIC_ESRI_API_KEY` | Claude A5, Antigravity C7 |
| **Expo** — https://expo.dev | Sign up (free); run `npx eas login` on your PC | — | Claude A1, A18 |
| **Launch districts** | Pick 2–3 districts and tell Antigravity before C2 | — | C2 content |

## A good daily rhythm

- Morning: sync all, give each agent its next step.
- Whenever an agent stops: open the PR, merge if green, sync the others when they're idle, next step.
- Evening: ask each agent to write its hand-off notes, merge everything that's green.
