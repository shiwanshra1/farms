# Anvaddya Farms — Phase 2 roadmap (pilot regions + PHASE_2_SPEC)

**Written:** 18 Dec 2026, from `PHASE_2_SPEC.md` (16 Dec) and the founder's decisions of 18 Dec:
- Pilot regions only, not all of India (D1 write limit hit on 17 Dec).
- All districts and languages below approved by the founder.
- Photo and document uploads stay in the next phase (Part L).
- Everything stays free: Firebase Spark, Cloudflare Free, no card.

**Status:** plan only. Nothing here has been built. Step ids match `PHASE_2_SPEC.md` §18; new steps are marked **(new)**.

---

## 1. Pilot regions

Each region goes live when its language and its crop content are ready. Districts outside the pilot can still sign up (village search stays India-wide, it uses KV, not D1), but see "Your area is coming soon" where district data is needed (mandi prices, plans, alerts).

### Wave 1 — Hindi

| Circle | State | Districts |
|---|---|---|
| 1 Purvanchal + west Bihar | Uttar Pradesh | Ballia, Mau, Azamgarh, Varanasi, Ghazipur, Jaunpur, Gorakhpur, Deoria |
| | Bihar | Buxar, Siwan, Saran (Chhapra), Bhojpur |
| 2 Central UP | Uttar Pradesh | Lucknow, Barabanki, Unnao, Rae Bareli, Sitapur |
| 3 Haryana | Haryana | Faridabad, Palwal, Gurugram, Karnal, Kurukshetra |
| 4 West UP / NCR | Uttar Pradesh | Gautam Buddh Nagar (Noida, Greater Noida), Ghaziabad, Meerut, Hapur, Bulandshahr, Baghpat |
| 5 Madhya Pradesh | Madhya Pradesh | Indore, Dewas, Ujjain, Narmadapuram |
| 6 Rajasthan | Rajasthan | Kota, Sri Ganganagar |

**34 districts.**

### Wave 2 — Marathi

| State | Districts |
|---|---|
| Maharashtra | Nashik, Pune (incl. Baramati), Jalgaon, Kolhapur, Sangli, Nagpur |

### Wave 3 — Punjabi and Gujarati

| State | Districts |
|---|---|
| Punjab | Ludhiana, Patiala |
| Gujarat | Rajkot, Anand |

### Wave 4 — new languages (Telugu, Kannada, Malayalam, Assamese)

| State | Districts | Language |
|---|---|---|
| Andhra Pradesh | Guntur, Krishna (and NTR, split from Krishna in 2022) | Telugu |
| Karnataka | Belagavi, Dharwad | Kannada |
| Kerala | Thrissur, Palakkad, Ernakulam | Malayalam |
| Assam | Kamrup, Nagaon, Jorhat | Assamese |

**Total: 55 districts across 4 waves** (34 + 6 + 4 + 11). Telugu, Kannada and Malayalam are not in the spec's language list (pa, mr, gu, bn, as); they are added here.

### Crop content each wave needs (founder to verify; examples, not agronomy)

| Wave | Likely main crops to add or check |
|---|---|
| 1 | Wheat, paddy, mustard, sugarcane, potato, pulses, maize, vegetables; soybean and gram (MP); kinnow (Sri Ganganagar) |
| 2 | Onion, grapes, sugarcane, banana, soybean, cotton, oranges, pomegranate |
| 3 | Wheat, paddy, cotton, groundnut, fodder (dairy) |
| 4 | Chilli, paddy, cotton (AP); sugarcane, cotton (KA); coconut, rubber, banana, spices (KL); paddy, tea, vegetables (AS) |

---

## 2. The rule that protects the free plan

The 17 Dec block came from the all-India mandi import, its price history and the live top-up writing to D1. Phase 2 adds more D1 tables (soil and climate per area, district crop stats, marketplace and land mirrors, model logs). So the first new step makes one **pilot list** control every data job:

- **One content file** `pilotRegions.json`: districts (LGD codes), wave, language, status (`live` / `next` / `planned`).
- **Mandi daily import:** only pilot districts.
- **Mandi live top-up:** only pilot districts, with a daily cap.
- **Mandi history:** only pilot districts and their crops.
- **ML data (soil, climate, elevation, crop stats):** only cells inside pilot districts plus one ring.
- **D1 write budget guard:** every job records its writes in `job_runs`; a job stops for the day at 60,000 total writes and the console Data health page shows the count. Big loads (history, ML features) run only on days with room.

Rough effect: the all-India import writes ~9,000 price rows a day (~36,000 written rows with indexes). 34 pilot districts are about 5% of India's districts, so a few thousand written rows a day. To be measured after the change, not assumed.

---

## 3. One release: 0.3.0

Founder, 18 Dec: everything in this plan ships together as **one APK, version 0.3.0**, not in stages. The 44 steps below are built and merged one by one on `main`; testers and farmers get nothing new until all of them are done and 0.3.0 is built. All four waves of pilot regions are in it; each region switches on in `pilotRegions.json` once its language is checked and its crop content verified, without a new APK.

**Agent time: about 17–23 working days**, not counting usage-limit pauses, the founder's checks and waiting for keys, translations or content.

The milestone names below (M0–M6) only group the steps; they are no longer separate releases.

## 4. Step by step

Each step: build → typecheck, lint, tests (+ rules tests when rules change) → lane check → commit → PR → CI → merge → next. App UI steps end with emulator checks before merge. Read and write costs stated in every PR.

### Before anything (founder)
1. Approve decisions D1–D13 in the spec, plus **D14** (pilot regions as above) and **D15** (uploads in the next phase).
2. List the exact buttons that land on the Home screen by mistake.
3. Still pending: team phone number, Esri key (satellite), verified Resend sending domain, notification icon.

### M0 — Fix, pilot, show

| # | Step | What it does |
|---|---|---|
| 1 | **S4** Docs and shared models | PRD/TRD/STEPS updated for Phase 2; all new data shapes (logs, plans, combos, listings, bookings, roles, pilot regions). Founder OK. |
| 2 | **P0 Pilot regions (new)** | `pilotRegions.json`; mandi import, live top-up and history limited to pilot districts; D1 write budget guard; "coming soon in your area" for others; Data health shows writes per job. |
| 3 | **A19** Button routing bug | Reproduce each button you list, write a failing test, fix. |
| 4 | **A20** Weather and risk on Crop and Plot detail | 10-day strip, risk per day for the crop's stage ("heavy rain Thu, crop is flowering: High"), what to do, Book help. Usually 0 extra reads. |
| 5 | **D8** Place coordinates | Every village/district/PIN gets a map point; `/v1/places/locate`. |
| 6 | **A21** Map search bar | Type a village or district on any map, it flies there. GPS stays. |
| 7 | **C12a** Wave 1 crop content (new split) | Crops for MP and Rajasthan added as PLACEHOLDER; founder verifies. |

### Marathi

| # | Step | What it does |
|---|---|---|
| 8 | **A37a Marathi (new split)** | Marathi strings for every screen (drafted by me, **checked by a native speaker**), Marathi voice where the phone has it. |
| 9 | **C12b** Wave 2 crop content | Onion, grapes, banana, pomegranate, etc. as PLACEHOLDER. Wave 2 goes live when verified. |

### M1 — Data and models (the ML layer)

Training happens on your PC or free Kaggle/Colab; the trained model is a small file the Worker and the phone both run. Every model ships first as a simple rule-based baseline, and a trained model replaces it only if it beats the baseline on past years **and** you approve it.

| # | Step | What it does |
|---|---|---|
| 10 | **D9** Data probes | Check each free source (soil, climate, elevation, crop statistics, ENSO/monsoon outlook, exports): licence, limits, coverage of pilot districts. |
| 11 | **M1** Feature pipelines | Python scripts on your PC build soil/climate/elevation per area for **pilot districts only**, and district crop history; loaded into D1 within the write budget. |
| 12 | **M2** Baseline models | Suitability, yield, price (existing forecast), season risk, profit ranking: rule-based, with ranges and reasons. |
| 13 | **M5** Shared evaluator | One small TS evaluator that runs model files the same way in the Worker and on the phone. |
| 14 | **B15** Engine 2.0 | "Ask for a plan" uses the new models; approvals queue unchanged. |
| 15 | **M6** Models in the Worker | Load model files from KV, fall back to baseline on any error. |
| 16 | **M3** First trained model | Yield model trained on district crop history; report vs baseline; you approve or not. |
| 17 | **K1** ML page in the console | Pipeline runs, model versions, approve button, seasonal outlook entry. |
| 18 | **M7** Models on the phone | Instant re-scoring when sliders or costs change; works offline, labelled with the data date. |
| 19 | **M8** Monitoring | Daily model counts, drift warnings, predicted vs actual after harvests. |

### M2 — Plan the season 2.0

| # | Step | What it does |
|---|---|---|
| 20 | **C12c** Combo content | Compatibility, combos, livestock, short-cycle flags, rotations (PLACEHOLDER). |
| 21 | **M4** Combo and layout engine | Picks 2–7 crops that grow well together within water and labour; draws rows/grid/borders on the plot. |
| 22 | **A22** Plan screens 2.0 | Tabs: Best crops · Better than your choice · Quick crops · Combos. |
| 23 | **A23** Layout screen + Start season with combos | Area sliders, layout on the map, one crop plan per crop. |

### M3 — The crop loop

| # | Step | What it does |
|---|---|---|
| 24 | **A24** Logs | Log action, problem, harvest, feedback (feedback trains the models). |
| 25 | **A34** Edit boundary + crop variety | Moved earlier from M5 (map search uses it). |
| 26 | **A25 + B16** Plan next season | Rotation shortlist with soil reasons, then the plan flow. |
| 27 | **A26** Organic toolkit | Recipes, 3-year move to organic, soil health, talk to the team. |

### M4 — Services and partners

| # | Step | What it does |
|---|---|---|
| 28 | **B17** Booking API | Ringing push to nearby available partners; first to accept wins; radius widens; falls back to the team. |
| 29 | **A27** Booking for farmers | Price estimate, live status, cancel, rate. |
| 30 | **A28** Partner mode | Same app, partner role: jobs, accept, status, earnings, availability. |
| 31 | **A29 + console C16–C19** | Setup projects with quotes; console dispatch, partners, rate cards, setup pipeline. |
| 32 | **A30** UPI pay | UPI app link and QR; "I paid" / "Payment received". No gateway. |

Founder: recruit first partners per pilot district and set rate cards and fees.

### M5 — Markets and land

| # | Step | What it does |
|---|---|---|
| 33 | **B18** Marketplace API | Catalogue near the buyer; order cascade village → 10 km → 20 km → 40 km → team. |
| 34 | **A31** Sell my produce, byproducts, buyers near me | Seller lists from a running crop; buyer orders; contact shown only after accept. |
| 35 | **A32** Export section | Export products, quality benchmarks, "your land suits this". |
| 36 | **B19 + A33 + console** Land listings | Mark land on the map, team verifies by phone and land records (no uploads), verified listings to buy/lease, village-level pins only. |

### M6 — Reach, money, console

| # | Step | What it does |
|---|---|---|
| 37 | **A35** Add my policy, nominate someone | |
| 38 | **A36** Field agent mode + group onboarding | |
| 39 | **A37b** Punjabi and Gujarati → Wave 3 | Native speaker check needed. |
| 40 | **B20 + A38** Razorpay premium | Only after you pick the premium features and check the Play Store billing rule. Safety features stay free. |
| 41 | **Console K2–K8** | Support inbox, plots map, zones and staff, crop library, care plans, rules bench, risk calendars, weather centre, broadcasts, mandi and buyers, schemes desk, insurance desk, privacy operations, translations, settings and audit log, marketplace, subscriptions, call list. |

### Wave 4

| # | Step | What it does |
|---|---|---|
| 42 | **A37c (new)** Telugu, Kannada, Malayalam, Assamese | Native speaker check needed. |
| 43 | **C12d** Wave 4 crop content | Chilli, coconut, rubber, tea, spices, etc. |

### Next phase (not in this plan)
Photo and document uploads, Crop Doctor, assistant/chatbot, outside India.

---

## 5. What I need from you, by milestone

| When | You |
|---|---|
| Before M0 | Approve D1–D15; button list; phone number; Esri key; Resend domain |
| M0 | Verify Wave 1 crop content (MP, Rajasthan crops) |
| Marathi | A Marathi speaker to check the strings |
| M1 | Python on your PC; ICRISAT registration; Kaggle account; approve the first trained model |
| M2 | Verify combos, compatibility, livestock content |
| M4 | First partners per district, rate cards, fees |
| M5 | Export content; who verifies land |
| M6 | Premium feature list; Razorpay keys (test first); Punjabi and Gujarati checkers |
| Wave 4 | Telugu, Kannada, Malayalam, Assamese checkers; Wave 4 crop content |

## 6. Risks to watch

- **Free limits:** D1 writes (guarded from P0), Firestore 20K writes/day once logs, bookings and orders grow, Workers 10 ms CPU for model runs (benchmark test in M5/M6).
- **Translations:** machine-drafted strings in a farmer app need a native speaker; wrong words cost trust.
- **Content:** every new region adds crops to verify; models are only as good as this content.
- **Training data:** trained models need real harvest outcomes, which only come after a full season of logs (M3). Until then the baselines run.
- **Usage limits:** this is the biggest pacing risk for the agent work.

## 7. Ship 0.3.0

44. Full checks (typecheck, lint, all tests, rules tests), version 0.3.0, signed phones APK (64-bit and older 32-bit), install on the emulator, walk every new screen in Hindi and English, release notes for testers.
