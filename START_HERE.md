# START HERE — running Claude Code and Antigravity together

You (Shiwansh) are the orchestrator. Two AI agents build Anvaddya Farms at the same time. Each one gets **its own folder, its own branch and its own set of folders it may touch**, so they cannot overwrite each other. You merge their work into `main` one step at a time.

| Agent | Builds | Branch | Folder on your PC | Its steps |
|---|---|---|---|---|
| **Claude Code** (Claude desktop app, Code tab) | Farmer Android app **and** the API, Firebase rules and shared models (`apps/mobile`, `apps/api`, `packages/server`, `firebase`) | `track/app` | `C:\dev\farms-claude` | 31 steps in one order (S0b, S1, A1, S2, B1 …) |
| **Google Antigravity** | Admin console, content data, design tokens, strings, legal page (`apps/console`, `apps/legal`, `packages/content`, `packages/tokens`, `packages/i18n`) | `track/console` | `C:\dev\farms-antigravity` | C1 → C8 |

`packages/shared` (data models and API contracts) is yours: only Claude edits it, and only when you say OK (steps S0b–S2 are pre-approved). The full step list with owners is in [`coordination/STEPS.md`](coordination/STEPS.md).

---

## Already ran the three-agent setup? Switch to two (5 minutes)

If you have a `C:\dev\farms-codex` folder, run this once in PowerShell:

```powershell
cd C:\dev\farms
git checkout main
git pull origin main
git worktree remove --force ..\farms-codex
git branch -D track/api
git fetch --prune origin
powershell -ExecutionPolicy Bypass -File scripts\sync-all.ps1
```

This deletes the Codex folder (nothing was built there), updates `main`, and brings the new rules into `farms-claude` and `farms-antigravity`. Then go to Step 3.

---

## Step 1 — Install once (about 30 minutes)

1. **Git for Windows**: https://git-scm.com/download/win (keep the defaults). Claude Code on Windows needs it.
2. **Node.js 22 LTS**: https://nodejs.org
3. **pnpm**: in PowerShell run `corepack enable` then `corepack prepare pnpm@10.28.0 --activate`.
4. **Claude desktop app**: https://claude.ai/download (sign in; Claude Code is in its **Code** tab).
5. **Antigravity**: https://antigravity.google (sign in with Google).
6. **Android Studio** (Android emulator and SDK; Claude needs it from step A1).
7. Tell Git your name once: `git config --global user.name "Shiwansh"` and `git config --global user.email "<your email>"`.

Use a folder **without spaces** such as `C:\dev`. Your Windows user folder has a space in it, and Android native builds often break on paths with spaces.

## Step 2 — Get the code and create the two agent folders (5 minutes)

```powershell
mkdir C:\dev
cd C:\dev
git clone https://github.com/shiwanshra1/farms.git
cd farms
pnpm install
powershell -ExecutionPolicy Bypass -File scripts\setup-worktrees.ps1
```

You now have three folders:
- `C:\dev\farms` — **yours**, always on `main`. No agent works here. You run the sync script from here.
- `C:\dev\farms-claude` and `C:\dev\farms-antigravity` — one per agent, each on its own branch with packages installed.

## Step 3 — Open each folder in its tool

- **Claude Code — recommended: the Claude desktop app.** Open the app → **Code** tab → new session → choose the folder `C:\dev\farms-claude` and run it **locally** on your computer. It shows each file change and asks before running commands, so it's the easiest to follow.
  - Also works: the terminal (`npm install -g @anthropic-ai/claude-code`, then `cd C:\dev\farms-claude` and `claude`), or the Claude Code extension inside Antigravity. Whatever you pick, point it only at `farms-claude`.
- **Antigravity**: Open Folder → `C:\dev\farms-antigravity`. In its settings keep terminal commands on "ask me first" (not auto-run).

Claude reads `CLAUDE.md`; Antigravity reads `AGENTS.md` plus `.agents/rules/lane.md`. Those files tell each agent its lane.

## Step 4 — First prompt for each agent (both can start now)

**Claude Code** (in `farms-claude`):
> Read CLAUDE.md, AGENTS.md, coordination/STEPS.md and coordination/status/app.md. You are the app agent. Do step S0b only. Before coding, restate its acceptance criteria and list the files you will create. When done, run the checks and `pnpm check:lane`, tick S0b in coordination/status/app.md, commit, push track/app, and stop.

**Antigravity** (in `farms-antigravity`):
> Read AGENTS.md, .agents/rules/lane.md, coordination/STEPS.md and coordination/status/console.md. You are the console agent. Do step C1 only. Before coding, restate what C1 needs and list the files you will create. When done, run the checks and `pnpm check:lane`, tick C1 in coordination/status/console.md, commit, push track/console, and stop.

**Every next step**, same prompt for either agent:
> Run `git fetch origin && git merge origin/main` and `pnpm install`. Then do your next unticked step from coordination/STEPS.md. Same rules: one step, restate the acceptance criteria first, run the checks and `pnpm check:lane`, tick it in your status file, commit, push your track branch, stop.

Tip: start a fresh Claude session every few steps. It continues from the hand-off notes in its status file and uses fewer tokens.

## Step 5 — The merge loop (after each finished step)

1. **Open a pull request** for the branch that finished:
   - Claude: https://github.com/shiwanshra1/farms/compare/main...track/app
   - Antigravity: https://github.com/shiwanshra1/farms/compare/main...track/console
2. **Wait for the green tick.** CI runs typecheck, lint, tests and the **lane check**. A red lane check means the agent touched the other agent's folders: tell it "Undo your changes outside your lane" and push again.
3. **Look at "Files changed".** If you see `packages/shared` or root config files, make sure you agreed to that change.
4. Click **Merge pull request** with **Create a merge commit** (not "Squash" or "Rebase": those break long-lived track branches). Do **not** delete the branch. Tip: GitHub → Settings → General → Pull Requests, untick "Allow squash merging" and "Allow rebase merging" once.
5. When the other agent is **between steps**, run from `C:\dev\farms`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\sync-all.ps1
   ```
   It skips a folder whose agent has uncommitted work; run it again later for that one.
6. Give the agent its "next step" prompt.

Merge small and often. On Saturday merge Claude's S0b and S1 first, because the console uses the shared models.

## Step 6 — When something comes up

| Situation | What you do |
|---|---|
| Antigravity needs an API route, model field or rules change | Pass its request to Claude: "Do this small change as its own step, then stop." Merge, sync, tell Antigravity to continue. |
| Claude needs a token, string or content change in Antigravity's lane | Same, the other way round. |
| Merge conflict during sync | Tell that agent: "Resolve the merge conflict with main, keeping both sides' work, run the checks, commit and push." |
| Conflict only in `pnpm-lock.yaml` | Tell the agent: "Take main's pnpm-lock.yaml, run pnpm install, commit." |
| An agent wants a paid service, a credit card, or to invent crop numbers | Say no. That's against `AGENTS.md`. |

Never let the two agents work in the same folder.

## Step 7 — Accounts and keys only you can create

**Never paste a secret key into an agent chat or commit it.** Put it in the git-ignored file shown, or set it with `wrangler secret put NAME` from `apps/api`. Copy the examples: `apps/mobile/.env.example`, `apps/console/.env.example`, `apps/api/.dev.vars.example`. Each agent folder needs its own copy of the files it uses.

| Account | Do this | Where the values go | Needed by |
|---|---|---|---|
| **Firebase** (Spark, free) — https://console.firebase.google.com | Create project; Firestore in **asia-south1**; Authentication → enable Google; add Android app `in.anvaddya.app` with your debug SHA-1; add a Web app | `google-services.json` → `farms-claude\apps\mobile\` (git-ignored). Web config → `farms-antigravity\apps\console\.env.local`. Service account key → email and private key into `farms-claude\apps\api\.dev.vars`, later `wrangler secret put FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`; then delete the downloaded JSON | Claude from B1/A3, Antigravity from C3 |
| **Google Sign-In** (same Google Cloud project) | OAuth consent screen; copy the **Web client ID** Firebase created | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `apps/mobile/.env` | Claude, A3 |
| **Meta WhatsApp Business** — https://developers.facebook.com — **start today, approval takes days** | Create app → add WhatsApp; use the free test number for now; create a permanent token (System User); webhook later at `https://api.<your-domain>/v1/whatsapp/webhook` | `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (any random string) as Wrangler secrets; `WHATSAPP_PHONE_NUMBER_ID` in `apps/api/.dev.vars`; number in `EXPO_PUBLIC_WHATSAPP_NUMBER` | Claude B12, A15 |
| **Cloudflare** (free) — https://dash.cloudflare.com | Sign up; add your domain; create a **KV namespace** and a **D1 database**; run `npx wrangler login` once | KV and D1 IDs go in `apps/api/wrangler.toml` (not secret); give them to Claude in B1 | Claude B1 |
| **Resend** — https://resend.com | Create an API key; verify your sending domain (until then it only emails your own address, fine for now) | `wrangler secret put RESEND_API_KEY`; locally in `apps/api/.dev.vars`. `REQUEST_EMAIL_TO` = your inbox | Claude B11 |
| **data.gov.in** — https://data.gov.in | Register, copy your API key | `DATA_GOV_IN_API_KEY` (Wrangler secret) | Claude B9 |
| **Esri ArcGIS Location Platform** — https://location.arcgis.com | Sign up; check no card is asked; create an API key for basemaps | `EXPO_PUBLIC_ESRI_API_KEY`, `NEXT_PUBLIC_ESRI_API_KEY` | Claude A5, Antigravity C7 |
| **Expo** — https://expo.dev | Sign up (free); run `npx eas login` | — | Claude A1, A18 |
| **Launch districts** | Pick 2–3 districts and tell Antigravity before C2 | — | C2 content |

## A good daily rhythm

- Morning: sync both, give each agent its next step.
- Whenever an agent stops: open the PR, merge if green, sync the other when it's idle, next step.
- Evening: ask each agent to write its hand-off notes, merge everything that's green.
