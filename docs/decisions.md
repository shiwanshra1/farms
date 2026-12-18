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
| 2026-12-13 | WhatsApp login parked; release builds show Google sign-in only (`EXPO_PUBLIC_WHATSAPP_LOGIN=1` brings it back) | Meta test delivery not working; it was slowing the build |
| 2026-12-13 | 1.1 D1: pastel design (green + white, blue accents), illustrated + animated, no photos (`docs/UX_REVAMP_1_1.md` §3.2) | Founder feedback on the first APK |
| 2026-12-13 | 1.1 D2: bottom bar Home · Mandi · centre camera (Crop Doctor Coming soon) · Seva · More; hamburger for profile | Simpler navigation |
| 2026-12-13 | 1.1 D3: places from LGD (codes as ids) served from KV; GPS → village via OSM-matched coordinates, no runtime third party | Pan-India, free, private |
| 2026-12-13 | 1.1 D4: mandi prices pan-India; daily rows kept 120 days, monthly medians 10 years | Fits D1 free limits |
| 2026-12-13 | 1.1 D5: forecast v1 = seasonal-naive-trend shown as a band with "not a promise"; ML later behind `PriceForecaster` | Honest, swappable |
| 2026-12-13 | 1.1 D6: land sell / buy / lease are service-request forms only; no public listings | Team handles offline |
| 2026-12-13 | 1.1 D7: optional Kisan ID, KCC, PM-KISAN, UPI ID, land record no. under the core purpose; no bank account numbers | DPDP risk; nothing pays farmers yet |
| 2026-12-13 | 1.1 D8: MSP and cost-of-cultivation values are content the founder enters | data.gov.in copies are outdated |
| 2026-12-13 | 1.1 D9: the console agent changes `packages/tokens` (C9); the app mocks the colours until C9 merges. S3 (shared models 1.1) pre-approved for the app agent | Keep lanes clean |
| 2026-12-13 | 1.1 fast path (`docs/UX_REVAMP_1_1.md` §18): agent runs the scripts; places as one KV key per state; GPS → village postponed (D3 last); mandi history 5 years stored as one row per series; screens first on sample data | App ready as soon as possible; no week of data loading |
| 2026-12-18 | Phase 2: `docs/PHASE_2_SPEC.md` approved as recommended (D1–D13): hybrid ML (Worker + phone, free), Python `ml/` folder for training only, uploads deferred, Razorpay premium only after the premium list and Play billing check, manual weekly fee settlement, partner mode in the same APK, any signed-in buyer, village-level land pins, cascade radii/timers in content, data sources each probed first, milestones M0→M6, no free-text place search beyond LGD, PRD Phase 2 + 3 merged | Founder: "Yes, approve all" |
| 2026-12-18 | D14 Pilot regions: 55 districts in 4 waves by language (Hindi now; Marathi; Punjabi + Gujarati; Telugu, Kannada, Malayalam, Assamese), list in `docs/PHASE_2_ROADMAP.md` §1; data jobs load only pilot districts; D1 write budget 60,000/day for our jobs | D1 free write limit hit on 17 Dec by all-India mandi data; investors want pilot users, not empty coverage |
| 2026-12-18 | D15 Photo and document uploads stay in the next phase (land verification by phone + state land records) | No free storage without a payment method |
| 2026-12-18 | The whole Phase 2 ships as one release, 0.3.0 (no interim releases to testers) | Founder's choice |
