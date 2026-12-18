# PHASE_2_SPEC.md — Anvaddya Farms Phase 2 (Phases 2 + 3 merged): intelligence layer, map search, crop loop, marketplace, bookings, land, money, field team, console

**For:** the coding agents working in `github.com/shiwanshra1/farms` (Claude Code = **app** track, Google Antigravity = **console** track).
**Written:** 16 Dec 2026, from the founder's review of release 0.2.1 (`Anvaddya-Feature-Status.docx`, 15 Dec) and his description of the next phase.
**Updated:** 16 Dec 2026 (second pass): §6.3 data sources expanded, §6.6 rewritten (cloud and phone both possible, for free), new §6.8 step-by-step plan for the AI layer, steps M5–M8 added.
**Hard rule for this phase (founder, 16 Dec):** the app stays **free**. No paid platform, no credit card, no billed API anywhere, including for ML data, training and hosting.
**Status:** DRAFT for the founder to approve. Nothing in this file is approved until the founder confirms the decisions in §17. Steps marked **founder OK needed** must not start before that.

> **Agent: read this first.** Every rule in `AGENTS.md` still applies: one step, then stop; lanes; `pnpm typecheck && pnpm lint && pnpm test` (+ `pnpm test:rules` when rules change) + `pnpm check:lane`; no paid services and no credit card; i18n for every string (en + hi); tap targets ≥ 56 dp; icon + word on buttons; speaker on every card; personal data only in Firestore (asia-south1); no secrets in the repo; Zod at every network boundary; do not invent agronomy (every number is content marked `PLACEHOLDER — founder to verify`). Every U/A step ends with emulator screenshots (hi + en) shown to the founder before it is merged (rule from 1.1 §18).
>
> **What changed from the PRD:** the founder merged PRD Phase 2 and Phase 3 into this one phase and added new features (machine-learning layer, combos and mixed farming, export section, Rapido-style booking, land marketplace, produce marketplace, Razorpay premium, map search). Where this file and `docs/PRD.md` §4A disagree, **this file wins** once approved. Update PRD §4A, TRD §1A and `coordination/STEPS.md` in step **S4** (founder-gated docs).

---

## 0. Contents

1. What the founder asked for (one list)
2. What stays as it is, and what is still Coming soon
3. Order of work (parts and milestones)
4. Part A — Fixes and quick wins (button bug, weather and risk per farm/crop)
5. Part B — Map search (village and district on the map)
6. Part C — Intelligence layer: data, models, serving (ML)
7. Part D — Plan the season: recommendations, combos, mixed farming, layouts
8. Part E — The crop loop: logs, harvest, feedback, next season, organic toolkit
9. Part F — Markets: sell my produce (local marketplace), buyers, byproducts, export section
10. Part G — Seva: Rapido-style bookings, partner mode, setup projects
11. Part H — Land: sell, buy, lease listings with verification
12. Part I — Money: UPI pay, Razorpay premium, platform margin
13. Part J — Profile, languages, field agent mode
14. Part K — Admin console (all remaining pages)
15. Part L — Later: uploads (land papers, photos), Crop Doctor, assistant, outside India
16. Data model, API, rules, cron, read/write costs, free-tier budget
17. Decisions for the founder to confirm
18. Ordered build steps with acceptance criteria
19. Founder to-dos

---

## 1. What the founder asked for

1. **Weather and risk projection when you tap a farm or a running crop.** Today Crop detail and Plot detail show no forecast and no risk. (§4.2)
2. **Fix buttons that land on the dashboard** (insurance, Seva and others, reported on the phone). The code routes them to real screens, so this is a bug to reproduce. (§4.1)
3. **Search a village or district on the map**, like Google Maps, then fly there and mark or find land (for my farm, for land to lease or sell). GPS stays. (§5)
4. **Machine-learning layer that powers the whole app**, built first: crop recommendation from latitude/longitude, soil, water, weather, seasonal outlook (El Niño / La Niña), drought, flood, market prices, cultivation cost and harvest time. Goal: **maximum profit for every farmer**. (§6)
5. **Higher-value alternatives**: "you planned guava; your land also suits kiwi or dragon fruit" (example only, not agronomy). (§7.2)
6. **Short-cycle options** between or under main crops: vegetables, seasonal fruit, dhania. (§7.3)
7. **Combos and farm design**: intercropping, companion planting, polyculture, mixed farming with animal husbandry; the app offers combos like "2 plants + 3 vegetables" or "3 plants + 4 vegetables", the farmer picks one, and the app gives area per crop, layout (grid / rows / borders), spacing, dates, care plan, cost and earnings. (§7.4–7.6)
8. **Plan next season** holds all of the above. (§8.4)
9. **Crop logs, log harvest, harvest feedback.** (§8.1–8.3)
10. **Organic toolkit**: recipes (own manure), soil improvement, crop cycle that keeps the soil rich, step-by-step move to organic, "talk to our team". (§8.5)
11. **Sell byproducts**; **export section** that shows what India exports and what new trade deals open, the quality benchmark, and which farmers' land suits it. (§9.3, §9.4)
12. **Sell my produce = local marketplace**: a buyer orders (e.g. 10 kg vegetables) from a seasonal catalogue listed by farmers; farmers in the buyer's village are notified first, then a wider radius, and so on. (§9.1)
13. **Rapido-style booking** for labour, tractor/equipment, drone spraying and expert visits: the farmer picks the work, a ticket is raised, every provider nearby gets a ringing notification, the first to accept goes; the platform keeps a margin. (§10.1)
14. **Setup services** (drip, integrated farm, hydroponics and the rest) stay team-handled from the console. (§10.3)
15. **Land**: sell land by finding it on the map and marking it; papers are checked by the team; verified land is listed in a Buy / Lease section. Paper uploads come later (§15.1). (§11)
16. **Razorpay** for premium subscriptions (the founder will give the key; which features are premium is still open). (§12.2)
17. **Assistant / chatbot with full control of the app**, **Crop Doctor**, **outside India**: keep in mind, build later. (§15)
18. Everything from the PRD's old Phase 2 and Phase 3 lists: field agent mode and group onboarding, more languages and dialect voice notes, console content editors, weather and risk centre, broadcasts and templates, support inbox, privacy operations, zones and staff, plots map editing, bookings dispatch, partners, rate cards, setup pipeline, mandi and buyers, schemes desk, insurance desk, add my policy, nominate someone, edit plot boundary, crop variety. (§13, §14)

## 2. What stays as it is, and what is still Coming soon

- **Stays:** every Phase 1 and 1.1 screen, the pastel design system and the 0.2.x revamp, Home = **1 Firestore read**, content as a KV bundle, care tasks computed on device, request emails through Resend, the approvals queue (nothing reaches farmers without approval unless the founder turns auto-send on), the free-tier stack (Firebase Spark, Cloudflare Free), the existing Request a service form (it stays as the fallback for every service that has no live provider nearby).
- **Still Coming soon after this phase (no build):** Crop Doctor, photos and uploads, AI assistant, payment gateway for orders (UPI intent only; Razorpay only for subscriptions, see §12), processing brand, organic and carbon certification, outside India. Part L describes how they will fit so nothing built now blocks them.
- **Hard limits that still apply:** no Google Maps (billed) — we use MapLibre + OpenStreetMap/Esri; no Firebase Storage or Cloud Functions; Workers 10 ms CPU and 50 subrequests per invocation; **5 Cron Triggers, all already in use** (§16.4 says how new jobs run inside them).

## 3. Order of work (parts and milestones)

| Milestone | Parts | Why first |
|---|---|---|
| **M0 Fix and show** | A (bug + weather/risk per farm/crop), B (map search) | Small, visible, asked for directly |
| **M1 Data and baseline models** | C1–C4 (data pipeline, feature store, baseline models behind the existing engine interface) | The founder wants the ML layer first; every later recommendation uses it |
| **M2 Plan the season 2.0** | D (alternatives, short-cycle, combos, layouts, mixed farming) | Biggest farmer value; uses M1 |
| **M3 Crop loop** | E (logs, harvest, feedback, next season, organic toolkit) | Produces the outcome data that trains M1 models |
| **M4 Services and partners** | G (Rapido booking, partner mode, dispatch, rate cards, setup pipeline), I1 (UPI) | Revenue (margin) |
| **M5 Markets and land** | F (produce marketplace, buyers, byproducts, export), H (land listings) | Needs partner/notification plumbing from M4 |
| **M6 Reach and console** | J (languages, agent mode, policy, nominee), K (remaining console pages), I2 (Razorpay premium) | Scale and operations |
| **Later** | L (uploads, Crop Doctor, assistant, outside India) | Needs storage or paid services |

Inside each milestone the console track works in parallel on the matching K steps.

---

## 4. Part A — Fixes and quick wins

### 4.1 Buttons that land on the dashboard (bug)

**Facts from the code (16 Dec):** Home quick tiles route to `/farm`, `/mandi`, `/insurance`, `/schemes` (`apps/mobile/app/(tabs)/today.tsx` `QUICK`); Seva tiles open `/request?type=…` (`app/(tabs)/seva.tsx`). So the founder's report is a runtime bug, not a placeholder.

Suspects to check, in order:
1. `app/index.tsx` redirect logic re-running on focus and sending the user back to `/today` (look for a `Redirect` that fires when the stack is re-mounted).
2. Route name clash: `(tabs)/mandi.tsx` and the `mandi/` folder; pushing `/mandi` from inside the tabs may resolve to the tab root.
3. Deep links / `router.replace` used where `push` was meant; `/today` redirect to `/(tabs)` from U3.
4. The Seva detail sheet closing and navigating before the push (race between sheet dismiss and `router.push`).

**Work:** founder lists the exact buttons → reproduce on the release APK and on the emulator → write a failing navigation test per button (deep-link test list from U3) → fix → test passes.

### 4.2 Weather and risk projection per farm and per running crop

New sections on **Crop detail** (`app/crop/[planId].tsx`) and **Plot detail** (`app/farm/[plotId].tsx`).

**Crop detail → "Weather and risk for this crop"**
- 10-day strip for the plot's H3 cell: icon, min/max °C, rain mm, wind; risk days marked with icon + word (never colour alone).
- **Risk for this crop at this stage**: for each of the next 10 days, `cropRisk(day, variant, dayOfCrop, thresholds)` = weather flags × `stageSensitivity` (existing pure functions in `packages/shared/src/risk.ts`), shown as Low / Medium / High with the threat word ("Heavy rain Thu, crop is flowering: High").
- **What to do**: the playbook steps for that threat from the bundle (already used by alerts), with **Book help** (opens the request or booking flow) and **Listen**.
- **Season outlook** card (after C3 ships): "This season: El Niño year, rain below normal likely" from the outlook feature; until then hidden.
- Approved risk alerts for this plan are listed (from the farmer's `alerts`, cache-first).

**Plot detail → "Weather and risk for this farm"**
- Same 10-day strip, plus one row per running crop with its highest risk in the 10 days, tap → Crop detail section.
- Plot facts that drive risk: flood-prone, water sources, district risk calendar windows for the current season ("Flood window: 15 Jul – 15 Sep, about 1 year in 2").

**Data and reads**
- Read `weatherCells/{plot.h3Cell}` with cache-first `get` (1 read; 0 when cached; most farmers' plots share the home cell, so the home doc's `weather.days` is used and **0 reads** when `plot.h3Cell === home.weather.cell`).
- If the plot's cell has no `weatherCells` doc (never scanned), call `GET /v1/weather/:cell` (Worker: MET Norway fetch through the existing `metno.ts`, writes `weatherCells`, rate-limited per farmer 10/day) and mark the cell active for `weatherScan`.
- No new listeners. Risk math runs on the device.

---

## 5. Part B — Map search: village and district on the map

**Goal:** on any map in the app (Mark land, Add plot, Edit boundary, Land sell/lease, Land listings browse), a search box finds a state, district, sub-district, village or PIN, and the map **flies there**. GPS ("Use my location") stays.

**What exists (16 Dec):** `app/places/search.tsx` searches pan-India LGD villages and districts by name or PIN, but only returns a pick to forms (About you, Profile, Mandi). LGD village rows have **no coordinates** (`packages/shared/src/places.ts`). The OSM matching from D3 already stores coordinates for matched villages in KV `places:v1:geo:<districtLgd>` (`lgd,lat,lng`, 3 decimals) and district outlines in `places:v1:distpoly:<stateLgd>`.

**Design**
1. **Coordinates for every place**
   - Village: from `places:v1:geo:<districtLgd>` when matched.
   - Not matched: sub-district centroid (computed in `scripts/places-osm.ts` from matched villages of that sub-district, else the district outline centroid) with `approx: true`.
   - District and state: bbox and centroid from the outlines.
   - PIN: centroid of its villages.
2. **API:** `GET /v1/places/locate?lgd=<code>&kind=village|subdistrict|district|state` → `{ lat, lng, bbox?, approx, zoom }` (Zod contract in `packages/shared/src/api.ts`). Reads 1 KV key per call; ETag; cached on device per district.
3. **App component `MapSearchBar`** (`apps/mobile/src/features/places/MapSearchBar.tsx`): reuses the on-device matcher from `features/places/search.ts` (transliteration, Levenshtein ≤ 2, works offline after the district file is loaded). Picking a result calls `locate` and moves the MapLibre `Camera` (`center`, `zoom` 15 for a village, 11 for a district, fit `bbox` when given) with an 800 ms animation. When `approx`, show the chip "Near this village — zoom in to find your land".
4. **Optional free text search beyond LGD (hamlets, landmarks):** not in this phase (Nominatim's usage policy forbids app-scale use; Photon/self-hosting costs money). Recorded in §17 D12.
5. **Satellite view:** Esri World Imagery once the founder gives the free key (already pending). Search works on the street map without it.

**Privacy:** search text is never logged; the coordinates of a farmer's chosen place are not stored unless they save a plot.

---

## 6. Part C — Intelligence layer: data, models, serving (ML)

> The founder: "we need to build a machine learning model first that could sustain everything in the application". This part builds the **data foundation, a feature store and baseline models** behind one interface, so the app works from day one with transparent rules and statistics, and real trained models replace them one by one as data arrives. **Where models run (phone vs free cloud) is an open decision (§17 D1).** The design below works for both.

### 6.1 Principles
- **Every model has a rule-based or statistical baseline** that ships first and keeps running as the fallback.
- **One interface per model** (`packages/shared/src/ml/*.ts`), the same idea as `forecast.ts` 1.1 §9.2: `predict(input) → { value, range, confidence, reasons[], modelVersion }`. Swapping the baseline for a trained model never changes callers.
- **Explainable**: every recommendation carries reasons in the farmer's language (existing reason keys pattern).
- **Human in the loop**: recommendations and alerts still go through the console approvals queue until the founder turns on auto-send per type.
- **No personal data in training sets**: farmer ids are replaced by salted hashes, coordinates rounded to the H3 cell (res 7, ~5 km²), names and phones never exported.
- **No invented agronomy**: crop suitability ranges, combos, spacing and recipes come from content files marked `PLACEHOLDER` until the founder verifies them; models learn weights, not facts.

### 6.2 Models in this phase

| Id | Model | Input | Output | Baseline (ships first) | Trained version (when data allows) |
|---|---|---|---|---|---|
| **M-SUIT** | Crop suitability | cell features (soil, climate normals, water, elevation), crop requirement ranges | 0–1 per crop variant + reasons | Rule scoring against content ranges (temperature, rain, pH, soil texture, water need, season window) | Gradient-boosted trees on district crop-area/yield history (ICRISAT/data.gov.in) + farmer outcomes |
| **M-YIELD** | Expected yield | suitability, variant, season, outlook, district yield history, management (organic/irrigated) | qtl/acre P10/P50/P90 | District 5-year median × suitability factor × outlook factor | Trees / quantile regression on district-year yields + harvest logs |
| **M-PRICE** | Harvest-time price | commodity, district/mandi, harvest month | ₹/qtl P10/P50/P90 | Existing `seasonal-naive-trend` (1.1 §9) | Seasonal model per commodity-state (e.g. trees on lags + seasonality), backtested |
| **M-RISK** | Season risk | cell, season, outlook (ENSO, IOD), risk calendar, crop tolerance | probability of loss events per threat + expected loss % | Existing risk calendar frequency × tolerance (PRD §8 rule 4) adjusted by outlook table | Logistic models per threat on district event history |
| **M-PROFIT** | Profit and ranking | M-SUIT, M-YIELD, M-PRICE, M-RISK, costs (content or farmer's own), area | expected profit range, risk-adjusted score, rank | Deterministic formula (§6.5) | Same formula; inputs improve |
| **M-COMBO** | Combo and layout planner | ranked crops, compatibility matrix, area, water, labour | 3–6 combos with area split and layout | Constraint search over content compatibility (§7.4) | Same search, weights tuned on outcomes |
| **M-NEXT** | Next season | plot history, soil nutrient balance, M-PROFIT for next season | rotation shortlist with soil reasons | Rules from rotation content (legume after cereal etc.) + M-PROFIT | Same, weights tuned |

Crop Doctor (image) and the assistant are Part L.

### 6.3 Data sources (all free; each needs a probe step to confirm id, licence and rate limits before use)

| Data | Source (candidate) | Granularity | How we store it |
|---|---|---|---|
| Soil texture, pH, organic carbon, N, CEC | ISRIC **SoilGrids** (CC BY 4.0) | 250 m grid | Pre-aggregated per H3 res-7 cell for India once, offline script → `cell_features` |
| Soil health card summary | data.gov.in soil health datasets | district/block | Content table (`PLACEHOLDER` until checked) |
| Climate normals (rain, temperature, humidity, solar) | NASA **POWER** daily/climatology API (free, no key) | 0.5° grid | Per cell, offline script → `cell_features` |
| Elevation, slope | SRTM / Copernicus DEM (free) | 30–90 m | Per cell, offline |
| Daily rain, district | data.gov.in daily district rainfall (`6c05cd1b-ed59-40c2-bc31-e314f39c6971`, see 1.1 §7) | district/day | D1 `district_rain` (only when current rows exist; D7 skipped for now) |
| Forecast 10 days | MET Norway (existing) | point | `weatherCells` (existing) |
| Seasonal outlook: ENSO (ONI/Niño 3.4), IOD | NOAA CPC / BoM public indices; IMD seasonal forecast text entered by the founder | global / national | KV `outlook:current` + D1 `outlook_history` |
| District crop area, production, yield (history) | data.gov.in crop production (`35be999b-0208-4354-b557-f6ca9a5355de`), ICRISAT district-level database | district/year/crop | D1 `district_crop_stats` |
| Mandi prices | data.gov.in Agmarknet (existing) | mandi/day | D1 (existing) + `mandi_monthly` |
| MSP, cost of cultivation | Content (`msp.json`, `costs.json`, existing, `PLACEHOLDER`) | crop/state | KV bundle |
| Crop requirement ranges, tolerance, spacing, compatibility, rotations, recipes | **Content** entered/verified by the founder (new files, §7) | crop | KV bundle |
| Exports | APEDA / DGCI&S export statistics; trade-agreement notes entered by the founder | product/country/year | Content `exports.json` |
| Farmer outcomes | App logs, harvests, feedback (Part E) | plot/season | Firestore (personal) → anonymised export → training |

Everything above except farmer outcomes is non-personal and may live in D1/KV.

**Also useful (free, to probe in D9):**
- data.gov.in: Soil Health Card summaries, crop-wise area/production/yield (APY, Directorate of Economics and Statistics), district rainfall, reservoir levels, groundwater level datasets, MSP history, cost of cultivation (old but useful for ratios), Agmarknet (in use).
- ICRISAT District Level Database (DLD): ~50 years of district crop area, yield, irrigation, fertiliser use, rainfall. The best single training table for yield and suitability (free download after registration).
- Bhuvan (ISRO/NRSC): land use / land cover, wasteland and drought layers (free viewing and downloads; check licence per layer).
- FAO: GAEZ v4 crop suitability rasters (free, CC BY-NC-SA 3.0 IGO, so check that commercial use is allowed before training on it; otherwise use only for validation), FAOSTAT for national yields and trade.
- CHIRPS rainfall (free, 0.05°, 1981–now) for district rainfall history when data.gov.in rows are missing.
- Copernicus/ESA WorldCover land cover (free, CC BY 4.0).
- NOAA CPC ONI table (ENSO history since 1950) and BoM/JAMSTEC IOD index: tiny text files, fetched monthly.
- APEDA and DGCI&S/TradeStat export statistics (free web tables) for the export section.
- Public plant-disease image sets (PlantVillage, PlantDoc) for Crop Doctor later (Part L).

**The data.gov.in key:** the founder already has one. It is stored only as `DATA_GOV_IN_API_KEY` in Wrangler secrets (production) and in the git-ignored `apps/api/.dev.vars` and `ml/.env` (local pipelines). Never in the app bundle, never committed, never printed in logs or reports. Pipelines read it from the environment and fail with a clear message if it is missing. Respect data.gov.in rate limits (page size ≤ the dataset's max, a pause between pages, resumable cursors as in the mandi import).

### 6.4 Feature store
- **`cell_features` (D1)**: one row per H3 res-7 cell that has (or may have) a plot: soil (texture class, pH, OC, N), climate normals per month, elevation, slope, district LGD, agro-region, flood/drought frequency from risk calendars, distance to nearest mandi with data. Built offline for launch states first, then all India (India ≈ 0.7 M res-7 cells; build only cells inside districts with farmers, plus a neighbour ring, to stay under D1 free storage of 5 GB and write limits). Refreshed yearly.
- **`district_crop_stats` (D1)**: district × crop × year: area, production, yield.
- **`outlook` (KV + D1 history)**: ENSO phase and strength, IOD, IMD monsoon forecast category (founder enters text and category in the console, §14).
- **Training exports**: `pnpm ml:export` (Worker admin route or script with the service account) writes anonymised CSV/Parquet of plots (cell, soil, water), plans, logs, harvests, feedback. Never names, phones, exact coordinates.

### 6.5 Profit and ranking formula (M-PROFIT, deterministic)
For a crop variant `v` on area `a` acres:
- `yield = M-YIELD.P50(v)`, `yieldLow = P10`, `yieldHigh = P90`
- `price = M-PRICE.P50(v, harvestMonth)`, with P10/P90
- `cost = farmer's own costs if entered, else content costs(v, state)`
- `income range = yield × price` over the low/high combinations; `profit = income − cost`
- `expectedLoss = Σ_threat P(threat) × lossFraction(threat, v)` from M-RISK
- `riskAdjustedProfit = profit × (1 − expectedLoss)`
- `score = w1·suitability + w2·normalise(riskAdjustedProfit) + w3·(1 − expectedLoss) + w4·marketDepth + w5·rotationBonus − w6·careBurden`
- Weights live in content `ml/weights.json` (`PLACEHOLDER`) so the founder can tune them without a release.
- Output always shows **range + risk + reasons**, never a single promised number ("estimate, not a promise").

### 6.6 Where models run: both cloud (free) and the phone are possible

**Short answer for the founder:** yes to both, at no cost. **Cloud:** the trained model can be hosted for free inside our existing Cloudflare Worker. Once it is trained, it is a small file (a JSON list of decision trees or a weight table), so the Worker runs it like any other code. **Phone:** yes. The same model file can be shipped to the phone in the content bundle and run there, offline. Training never happens on the phone or in the Worker. It happens on the founder's PC or a free notebook, and only the finished model file is shipped.

| Where | What runs there | Why | Free limits that matter |
|---|---|---|---|
| **Cloudflare Worker (cloud, free plan)** | The full recommendation run when a farmer taps **Ask for a plan**: M-SUIT, M-YIELD, M-PRICE, M-RISK, M-PROFIT, M-COMBO, M-NEXT | Needs fresh data the phone doesn't have (all mandi prices, `cell_features`, district stats, outlook). The result goes through the approvals queue anyway | 10 ms CPU per request, 128 MB memory, 100K requests/day, 3 MB compressed script size. Tree models of a few hundred trees × ~20 crops fit when features are pre-computed. Model files load from KV (25 MB per value), not from the script |
| **The phone (on-device)** | Quick re-scoring when the farmer changes things: area split sliders, combo changes, "what if I use my own costs", per-day crop risk (§4.2), health score, and offline suggestions | Instant, works without signal, costs 0 server requests | Model JSON ≤ ~1 MB per model in the bundle. Runs in JS (Hermes); a few thousand tree evaluations take milliseconds |
| **Phone, later: TFLite / ONNX Runtime Mobile** | Crop Doctor image model (Part L) | Images can't go to a free server at scale; on-device is the free way | Adds ~2–8 MB to the APK per model. Needs the dev build (we already have one) |
| **Free cloud, later: Cloudflare Workers AI** | Assistant/chatbot LLM, text embeddings (Part L) | Large language models can't run in a Worker script or on low-end phones | Free daily allocation ("neurons"); stop when it runs out, never upgrade |
| **Not used** | Firebase ML / Vertex AI, AWS/GCP/Azure ML endpoints, paid GPU hosts | Need billing or a card | — |
| **Fallback, not primary** | Hugging Face Spaces (free CPU) | Only if a model ever can't run in TS: it sleeps when idle (slow first call) and has no uptime promise | Free CPU tier |

**Recommended setup: a hybrid of both (founder discussion, 16 Dec).** The cloud (Worker) gives fresh results when the farmer is online. The phone takes over when they are offline or are only changing their own inputs. New model versions reach both through the content bundle, with no app release. The catch with the phone is that it only knows the market, weather and outlook data it last downloaded. So phone-only results are labelled with the date of that data, and an approved plan always comes from the Worker.

**Rule:** the same model file and the same TS evaluator (`packages/shared/src/ml/evaluate.ts`) run in both the Worker and the phone, so they always give the same answer for the same input. Tests check this (§6.8 step 6).

**Model formats we allow:**
- **Tables and coefficients** (JSON): the baselines, linear/logistic models, seasonal price tables.
- **Tree ensembles** (JSON): gradient-boosted trees (LightGBM or XGBoost) trained in Python and exported as a JSON tree list `{ features[], trees: [{ feature, threshold, left, right, value }] }`. Our ~100-line TS evaluator walks them. No Python at run time.
- **TFLite/ONNX** only for image or sequence models on the phone (Part L).

### 6.7 Model lifecycle
- `ml/` layout: `ml/data/` (git-ignored raw), `ml/pipelines/` (fetch + feature build), `ml/train/` (one script per model), `ml/eval/` (backtests, reports), `ml/export/` (writes `packages/content/data/ml/<model>.json` with `modelVersion`, feature list, metrics).
- Every model file carries `modelVersion`, `trainedAt`, `features`, `metrics` (MAE/coverage for yield and price; Brier score for risk; ranking hit-rate for suitability), and is published with `content:publish` like any content.
- **Gate**: a trained model replaces the baseline only if its backtest beats the baseline on the holdout years (report committed in `ml/eval/reports/`), and the founder approves in the console **ML page** (§14).
- **Monitoring**: the Worker logs per-model prediction counts and input-missing rates to D1 `ml_runs` (no personal data); the console shows drift (input distribution vs training) and, once harvests arrive, realised vs predicted yield/price.

### 6.8 Step-by-step plan: bringing the AI layer into the app (all free)

**Stage 0. Set up (one evening)**
1. The founder approves D1, D2 and D10 (§17).
2. Create `ml/` with a `README.md`, `requirements.txt` (pandas, numpy, scikit-learn, lightgbm, pyarrow, requests, rasterio, h3, geopandas), `.env.example` (`DATA_GOV_IN_API_KEY=`) and a `.gitignore` for `ml/data/`, `ml/.env` and the big outputs.
3. The founder puts the key into `ml/.env` (local) and confirms `DATA_GOV_IN_API_KEY` is already a Wrangler secret (it is used by the mandi import).
4. Python 3.11+ on the founder's PC (or use Kaggle/Colab, step 3 below). No GPU needed for the tabular models.

**Stage 1. Collect the data (pipelines, on the PC)**
1. `ml/pipelines/datagov.py`: generic resumable fetcher for data.gov.in resources: key from env, page through `offset`/`limit`, save raw JSON pages to `ml/data/raw/<resource>/<page>.json`, keep a manifest so a rerun continues, pause between calls, never print the key (URLs are logged with `api-key=***`).
2. One small module per dataset (crop APY, soil health card, district rainfall, reservoirs/groundwater if useful) that turns raw pages into a clean Parquet table with LGD district codes (reuse the Agmarknet → LGD name matching from 1.1 §7.4).
3. Non-data.gov.in sources: ICRISAT DLD (downloaded CSVs placed in `ml/data/raw/icrisat/`), SoilGrids (REST per point or the downloadable COG tiles for India), NASA POWER (climatology per grid point, cached), DEM tiles, ENSO/IOD text files.
4. `ml/pipelines/cells.py`: builds the H3 res-7 cell list (cells with plots + one ring, then whole launch states) and joins soil, climate, elevation, land cover and district into `cell_features.parquet`.
5. `ml/pipelines/labels.py`: training labels: district-year-crop yield (DLD + APY), crop area share as a proxy for suitability, price history from our D1 `mandi_monthly` export, and farmer outcomes (§6.4 anonymised export) once they exist.
6. Data checks (`ml/pipelines/checks.py`): row counts, missing %, value ranges, duplicate keys; the pipeline fails loudly on a bad file.

**Stage 2. Load features into the app's free storage**
1. `ml/export/to_d1.py` writes `cell_features`, `district_crop_stats` and `outlook_history` as SQL files of ≤ 90k rows.
2. `wrangler d1 execute anvaddya --remote --file …` per file (resumable manifest, the same as the 1.1 mandi backfill). D1 free limits: 100K rows written per day, so an all-India build is spread over several days; launch states fit in one.
3. Small lookups the phone needs (district normals, outlook) go into the content bundle (KV), not D1.

**Stage 3. Train (free)**
- **Where:** (a) the founder's PC, the default for tabular models (minutes, not hours); (b) **Kaggle Notebooks**, free with a phone-verified account, about 30 GPU hours/week plus CPU sessions of up to 12 h, private datasets allowed; (c) **Google Colab free**, with sessions that disconnect. Upload only the anonymised, non-personal Parquet files to Kaggle/Colab, never raw farmer data. Our first models don't need a GPU; it only matters for Crop Doctor later.
- **How:** one script per model in `ml/train/` (`suitability.py`, `yield.py`, `price.py`, `risk.py`):
  1. Split by **time** (train on years ≤ Y−3, validate on Y−2 and Y−1, test on the latest year), never randomly, so the test looks like real future use.
  2. Baseline first (the TS rule baseline reproduced in Python), then LightGBM with small settings (≤ 300 trees, depth ≤ 6) to keep the model fast in the Worker.
  3. Quantile models (P10/P50/P90) for yield and price, so the app can show ranges.
  4. Write metrics: MAE and interval coverage (yield, price), Brier score (risk), top-3 hit rate against what districts actually grow (suitability).
  5. Fix random seeds; log data versions so a run can be repeated.

**Stage 4. Evaluate and approve**
1. `ml/eval/report.py` writes `ml/eval/reports/<model>-<version>.md`: metrics vs the baseline, by state, plus worst districts.
2. Rule: a trained model goes live only if it beats the baseline on the test year in most launch states **and** the founder approves it on the console ML page (K1). Otherwise the baseline stays.

**Stage 5. Export**
1. `ml/export/trees_to_json.py` turns the LightGBM model into our JSON tree format, with `modelVersion`, `trainedAt`, `features` (names + order + units), `metrics` and `dataVersion`.
2. Parity check: 1,000 random rows scored by Python and by the TS evaluator (`pnpm ml:parity`) must match within 1e-6.
3. The file goes to `packages/content/data/ml/<model>.json` (console lane: the console agent or the founder commits it), size ≤ 1 MB, or ≤ 5 MB for Worker-only models, which are then marked `serverOnly` and left out of the phone bundle.

**Stage 6. Serve in the Worker (cloud, free)**
1. `content:publish` puts the model JSON into KV with the bundle version.
2. The Worker loads each model once per isolate (module-level cache keyed by `modelVersion`) and calls `evaluate()` in the plan route (B15).
3. Features come from D1 (`cell_features` row for the plot's cell, district stats) plus the request (plot area, water, history). 1–3 D1 reads per plan.
4. CPU guard: a benchmark test fails if a 20-crop ranking takes > 5 ms on CI; if a model grows too big, cut trees or move the model to the phone.
5. The result is stored in `recommendations` with `modelVersions` and goes to approval as today.

**Stage 7. Serve on the phone (after training)**
1. Models not marked `serverOnly` ride in the content bundle the phone already caches, so there are no new downloads or new reads. The phone refetches only when `home.bundleVersion` changes.
2. The same `evaluate()` from `packages/shared` runs in the app for re-scoring (§6.6 table): slider changes, own costs, combo edits, per-day crop risk, health score, offline suggestions.
3. Phone-side features: the plot's cell features come with the recommendation (the Worker copies the ~30 numbers into the recommendation doc) and are cached, so the phone needs no D1 access.
4. Optional later: a fully offline "rough plan" for a new plot without signal, using the district-level features in the bundle. It is shown as "rough, ask for a full plan when online" and is never sent as approved advice.

**Stage 8. Offline and failure fallback**
- No signal: the phone uses its cached bundle models and cached recommendation; screens show the offline banner as today.
- A model file missing or invalid (Zod check fails): the code falls back to the baseline in `packages/shared` and logs `ml_fallback` (no personal data).
- Worker over CPU or erroring: the plan route retries with the baseline only, and the console sees "baseline used".
- Outlook or prices stale (> 45 days / > 7 days): the model runs with neutral values and the reasons say so ("price data is old").

**Stage 9. Updating models (no app release needed)**
1. Retrain (monthly for price, each season for yield and suitability, after each harvest season with farmer outcomes).
2. Evaluate → founder approves → export → `content:publish` → the Worker and phones pick it up through the bundle version.
3. Rollback = publish the previous bundle version (kept in KV, `bundle:<version>`).
4. TFLite models (Part L) are the only ones that need an app update, unless they are downloaded later from free storage.

**Stage 10. Monitoring (free)**
1. Worker: D1 `ml_runs` (date, model, version, count, avg CPU ms, fallback count, missing-feature rate). No personal data, one row per model per day (upsert), so it stays inside D1 write limits.
2. Drift: weekly in the `daily` cron, compare the week's input distributions (stored as histograms in `ml_runs`) with the training ones; flag on the console ML page.
3. Outcome tracking: after harvests are logged, a script (or console page) compares predicted P10–P90 with actual yield and price: interval coverage target ~80%.
4. Farmer feedback (§8.3), "was the recommendation right?", is shown per model version.
5. Alerts to the founder through the existing Data health page; no paid monitoring tools.

**Stage 11. Later (Part L), same pattern**
- Crop Doctor: train on Kaggle GPU (free) with PlantVillage/PlantDoc plus our labelled photos → TFLite (int8, ≤ 8 MB) → on-device; uploads for expert review need storage (D3).
- Assistant: Workers AI free allocation with tool calls into our own API; it falls back to the voice intent matcher when the daily allocation runs out.

---

## 7. Part D — Plan the season 2.0: recommendations, alternatives, short-cycle crops, combos, mixed farming, layouts

Replaces the content of F15/F16/F17 (the flow and approval stay).

### 7.1 Flow
1. **Plan this season** (plot) → "What are you planning?" (optional: pick a crop or "Suggest for me") → **Ask for a plan**.
2. Engine runs (M-SUIT → M-YIELD → M-PRICE → M-RISK → M-PROFIT → M-COMBO), result saved as a `recommendations` draft → console approval (existing) → farmer notified.
3. Farmer sees four tabs: **Best crops · Better than your choice · Quick crops · Combos**. Every card: fit, risk %, investment, expected income and profit range, harvest month, best time to sell, care level, 2-line reasons, Listen, Compare, Select.
4. **Select** a single crop or a combo → **Layout** screen → **Start season** (creates one `cropPlans` per crop with its area and layout reference).

### 7.2 Better than your choice (alternatives)
- If the farmer named a crop, show up to 3 crops with **higher risk-adjusted profit** and suitability ≥ the named crop's, same land and water, with the difference ("about ₹18,000–₹26,000 more per acre, more care needed, longer to first harvest").
- Perennials (fruit trees) show years to first harvest, establishment cost, and yearly profit from year N, from content; never compared to a one-season crop without saying so.

### 7.3 Quick crops (short-cycle)
- Crops with duration ≤ 90 days (content flag `shortCycle`) that fit before, after, or under the main crop: e.g. leafy vegetables, dhania, moong (examples; content decides). Shown with "fits between X and Y" dates.

### 7.4 Combos: intercropping, companion planting, polyculture, mixed farming
- **Content (new):** `compatibility.json` (pairs: companion / neutral / avoid, with reason keys), `combos.json` (named patterns: main + intercrop rows ratio, border crops, trap crops, tree + under-storey), `livestock.json` (dairy, poultry, fish pond, goat, bee boxes: space, water, cost, feed from crop residue, income), all `PLACEHOLDER`.
- **M-COMBO search:** pick 2–7 crops from the ranked list such that every pair is companion or neutral, total water need ≤ water available, labour peaks do not overlap beyond a limit, sowing windows fit; area split maximises total risk-adjusted profit with a minimum share per crop; diversity bonus lowers combined risk (different threats). Return 3–6 combos labelled by size ("2 fruit plants + 3 vegetables", "3 + 4") with totals.
- **Mixed farming:** when the plot is ≥ the content minimum and water allows, a combo may include a livestock unit or a fish pond, with residue → feed → manure links shown.

### 7.5 Layout
- **Pattern** per combo: rows (ratio e.g. 1:2), grid (spacing m × m), border/boundary planting, alleys (tree rows with crops between), beds.
- On the plot map (MapLibre): draw the layout over the plot outline as coloured strips/dots with icons + words, area per crop, number of plants (from spacing), north arrow. Pure function `layoutPlot(boundary, pattern, shares) → GeoJSON` in `packages/shared/src/layout.ts` (Turf), unit-tested.
- Farmer can change the split with sliders (sum fixed) and pick another pattern; projection updates on device.

### 7.6 Output after the farmer chooses
For the chosen plan: area per crop, layout, plant counts, sowing dates, care plan per crop (existing care templates), combined cost and earnings range (projection screen per crop + a combined total), risk summary, best time to sell each crop.

---

## 8. Part E — The crop loop

### 8.1 Logs (F21)
- **Log action** (chips from content: sowing, irrigation, fertiliser, spray, weeding, other; date; quantity; cost ₹ optional; note ≤ 300 chars; voice-to-text later).
- **Log problem** (chips: pest, disease, water logging, dry spell, hail, animal damage, other; severity 1–3; affected area %; note). A problem log offers **Book expert visit** (Part G) and, later, Crop Doctor.
- Writes 1 `logs` doc (kinds already in the model: `action`, `problem`); costs feed **My actual costs**.

### 8.2 Log harvest
- Date, quantity (qtl/kg), sold now / stored, price ₹/qtl if sold, where sold (mandi / trader / marketplace), quality grade (optional). Ends the plan (`status: 'harvested'`) when the farmer says it is the last picking; multi-pick crops log several harvests.

### 8.3 Harvest feedback (F39)
- After the last harvest: overall (1–5 with words), was the recommendation right (yes / partly / no + reason chips), would you grow it again, what went wrong (chips). Writes 1 doc in `logs` (`kind: 'feedback'`, add to the enum in S4). This is training data for §6.

### 8.4 Plan next season (F22)
- After harvest (or from Plot detail), M-NEXT suggests a rotation shortlist with soil reasons ("legume after wheat puts nitrogen back") and runs the same flow as §7 for the next season, pre-filled.

### 8.5 Organic toolkit (F23, expanded)
- **Recipes** (content `organic.json`, `PLACEHOLDER`): compost pit, vermicompost, gobar gas slurry, jeevamrut, beejamrut, neem spray, dashparni ark, etc. Picture + numbered steps + Listen + Share on WhatsApp (text link).
- **My move to organic**: a 3-year plan per plot (conversion period, green manure, rotation, bio-inputs, buffer strips), tasks added to the care plan with an "organic" tag.
- **Soil health**: what improves soil for this plot (from soil features + history), shown as actions.
- **Talk to our team**: opens the request form (`type: 'organic_help'`, add in S4).
- **Certification** (PGS-India / NPOP): Coming soon row (Part L).

---

## 9. Part F — Markets

### 9.1 Sell my produce: local marketplace (F33 expanded)
**Roles:** seller = farmer; buyer = any signed-in user (new role `buyer`, light onboarding: name, village by map search, consent).
- **Farmer lists produce:** crop (from running plans or any), quantity available, unit (kg/qtl/dozen/piece), price per unit (with today's mandi price shown as a guide), available from/to dates, pickup or delivery radius, grade/organic tag. Writes 1 `listings` doc. Village and H3 cell copied from the plot; **no exact location shown to buyers**.
- **Seasonal catalogue (buyer):** produce available near the buyer, grouped by category, from listings in the buyer's cell ring.
- **Order:** buyer picks items and quantity → `orders` doc → **cascade notification**:
  1. Round 1: sellers of matching listings in the buyer's **village** (same village LGD) — push to all; first to accept within 30 min takes it.
  2. Round 2: H3 ring k = 1 around the buyer's cell (~10 km), then k = 2, then k = 4 (~40 km), each with a timer.
  3. No acceptance → the order is offered to the team (console) and the buyer is told.
  Accept uses a Firestore transaction (first wins). Cascade timers run in the `*/5` cron dispatcher (§16.4).
- **After accept:** both see each other's first name and the agreed pickup point (village landmark text); phone numbers are shown only after acceptance and only for that order (rules). Status: placed → accepted → ready → handed over → paid → rated.
- **Payment:** UPI intent from buyer to seller (§12.1) or cash; the platform margin is invoiced to the seller later (§12.3). No escrow in this phase.
- **Reads/writes:** buyer catalogue = Worker query over D1 mirror of active listings (non-personal fields only) → 0 Firestore reads; order create 1 write; accept 1 transaction; seller's open orders = 1 listener (allowed: "open bookings" class).

### 9.2 Buyers near me
- Directory of traders, FPOs, processors, cold stores (console-managed `buyers` collection, non-personal business data), filter by crop and distance; Call / WhatsApp buttons; "Ask the team to connect me" = request.

### 9.3 Byproducts
- Same listing flow with category `byproduct` (straw, husk, manure, compost, cow dung cakes, seeds) and its own units.

### 9.4 Export section
- **Content `exports.json`** (`PLACEHOLDER`, founder-maintained): product, HS code, main importing countries, India's export value trend, quality benchmarks (residue limits, grades, certifications, packaging), new trade deals and what they open, states that supply it.
- **App:** Mandi → **Export** tab: list of products with "Your land suits this" badge when M-SUIT ≥ threshold for the farmer's plots; product page with the benchmark checklist and "Talk to our team" (request `export_help`).
- **No live trade data calls** in the app; the founder updates content.

---

## 10. Part G — Seva: Rapido-style bookings, partner mode, setup projects

### 10.1 Booking flow (farmer)
1. Seva → **Labour / Tractor & equipment / Drone spraying / Expert visit** → booking form: plot (or map pin), work type (chips from content per service), date and slot (Now / Morning / Afternoon / Full day / pick time), hours or acres, workers count (labour), machine type (equipment), crop and problem (drone/expert).
2. **Price estimate** from the zone rate card (`rateCards`) shown as a range, plus the platform fee line.
3. **Confirm booking** → `bookings` doc (`status: 'requested'`).
4. **Broadcast:** the Worker finds verified, available partners with that skill whose service area covers the plot's cell (zone or H3 ring), sends an **FCM high-priority push on a dedicated Android notification channel with a ringtone** ("New job: 3 workers, weeding, 2 km, ₹…"), first to **Accept** wins (transaction). Radius widens like §9.1 if nobody accepts in 10 min; after the last ring the booking goes to the console dispatch board and the farmer is told "Our team is arranging it" (the existing request path is the fallback).
5. **Live status:** Requested → Assigned (partner first name, rating, call button) → On the way → Started → Done → Paid → Rated. Farmer can **Cancel** before Assigned (free) and after with a reason. Location sharing of the partner: not in this phase (battery and privacy); "On the way" is tapped by the partner.
6. **Rate** 1–5 + chips; partner rates the farmer too (hidden, used for dispatch).

### 10.2 Partner mode (was "Partner app", now built inside the same app)
- Role `partner` set by staff after verification (console C17). Onboarding: name, phone (WhatsApp or Google login), skills, machines, service area (map search + radius), working hours, UPI ID for payouts.
- Tabs: **Jobs** (ringing offers, accept/decline), **My jobs** (status buttons), **Earnings** (completed jobs, platform fee, net), **Me** (availability switch on/off, documents later).
- Availability switch writes `partners/{id}.available`; the broadcast only rings available partners.
- **Experts** are partners with skill `expert_visit` (our own staff first).

### 10.3 Setup services (team-handled)
- Drip, integrated farm, hydroponic towers, farmhouse, gobar gas, compost pit, fish pond, poultry unit: **Setup catalogue** (content: what it is, typical cost range, subsidy hint, pictures as illustrations) → **Request a survey** (`setupProjects` doc, `stage: 'survey'`).
- Farmer's **Setup project** screen: stages Survey → Design → Quote → Finance → Build → Care; quote lines with subsidy deductions; **Accept quote · Ask a question · Pay by UPI** (§12.1). The team drives every stage from the console setup pipeline (C19).

### 10.4 Margin
- Rate card price = partner price + platform fee (content `fees.json` per service per zone, % or fixed). Shown to the farmer as a separate line. Collection in this phase: farmer pays the partner by UPI/cash; the partner owes the fee, tracked in the partner's ledger and settled weekly by UPI to the company (manual, console). Automatic split needs a payment gateway with route/split support (Part L / §17 D5).

---

## 11. Part H — Land: sell, buy, lease

### 11.1 Sell or lease out (owner)
1. Seva → Land → **Sell my land / Lease out my land**.
2. **Find the land on the map** (Part B search + GPS), then **mark the boundary** (reuse Mark land; or pick one of my plots).
3. Details: area (auto), asking price or rent (₹ per acre / per year), lease duration, water, road access, soil (auto), land record number (khasra/khatauni, optional text), owner name as on record, "I am the owner / I am authorised".
4. **Verification (this phase, no uploads):** the listing is saved as `landListings` `status: 'pending_verification'`; the team calls, checks the land record on the state Bhulekh portal by the record number, and visits if needed; console C-LAND sets **Verified** or **Rejected** with a note. Paper upload arrives in Part L (§15.1) and plugs into the same status.
5. Verified listings go live in **Buy / Lease land**.

### 11.2 Buy or take on lease (anyone)
- **Browse land** on a map and list: filter by district (map search), area, price, sale/lease, water. Pins are placed at the **village centroid**, not the exact plot (privacy); the exact boundary is shared only after the owner accepts an interest request.
- **I'm interested** → `landInterests` doc → team and owner notified → owner accepts → both get contact details for that interest only; the team follows up.
- Existing land request types (`land_sell`, `land_buy`, `land_lease_out`, `land_lease_in`) stay as the fallback and are migrated into listings/interests by staff.

### 11.3 Rules and privacy
- Owner name, record number and exact boundary are visible only to the owner and staff. Public listing fields: district, village name, area, price/rent, water, road, soil, verified badge, listing photos (later).
- Add listings and interests to PRD §10, export and erasure.

---

## 12. Part I — Money

### 12.1 UPI pay (bookings, setup, marketplace)
- **UPI intent** (`upi://pay?pa=<vpa>&pn=<name>&am=<amount>&tn=<ref>&cu=INR`) opens the farmer's UPI app; plus a QR on screen for another phone. Free, no gateway.
- Payee VPA = the partner/seller (bookings, marketplace) or the company (setup, platform fees).
- The app cannot confirm success reliably from the intent response; the payee taps **Payment received** (or the team in the console), and the payer can mark **I paid** with the UPI reference. Disputes go to the support inbox.

### 12.2 Razorpay premium subscriptions (**founder OK needed**, §17 D4)
- Razorpay Subscriptions: plans created in the Razorpay dashboard; the app opens Razorpay Checkout (`react-native-razorpay` in the dev build) for the subscription; the Worker verifies the webhook signature (`RAZORPAY_WEBHOOK_SECRET` in Wrangler secrets), and writes `subscriptions/{uid}` (status, plan, currentPeriodEnd). Entitlements read from `users/{uid}.entitlements` (written only by the Worker).
- **Which features are premium:** founder to decide (§17 D4). Candidates: unlimited plans per season, combo planner, export advice, priority dispatch, price alerts. Free tier must keep every safety feature (risk alerts, weather, care tasks) free.
- Razorpay merchant onboarding needs business KYC and a bank account, not a credit card; Razorpay fees are per transaction. Keys only in Wrangler secrets / `.env` (key id in the app is public, secret never).
- Google Play policy: digital subscriptions sold inside an Android app normally must use Google Play Billing; check before release (§17 D4).

### 12.3 Platform margin ledger
- `ledger/{id}` (staff-only): partner/seller, source (booking/order), gross, fee, status (due / paid), UPI ref. Weekly statement per partner in the console; partner sees **Earnings** and **Fees due**.

---

## 13. Part J — Profile, languages, field agent mode

- **Add my policy** (Insurance): scheme, policy number, insurer, crop, season, sum insured, premium, expiry → `policies` subcollection; reminders before claim windows (content).
- **Nominate someone** (DPDP nomination): name, relation, phone → `farmers/{id}.nominee*` (fields exist) + `dataRequests` `nomination` record.
- **Edit boundary** of an existing plot; **crop variety** on a running crop (S4 model change).
- **More languages:** pa, mr, gu, bn, as (strings via i18n namespaces; console Translations page C24 to fill them; fallback Hindi then English). **Dialect voice notes**: recorded audio per card key (needs storage → Part L; until then, phone TTS in the language where available).
- **Field agent mode** (A01–A07, PRD §6.8): role `agent`; tabs Farmers · Tasks · Me; add farmer with assisted consent (HAAN by WhatsApp or verbal with witness, flagged for re-confirmation), walk boundary, log visit, raise request/booking for a farmer, my tasks from the console, **group onboarding** by village/FPO (A06).

---

## 14. Part K — Admin console (console track unless noted)

All pages that were "Soon", plus new ones. Each lists reads per page load and uses pagination (25) and `count()` for totals.

| Page | What it does |
|---|---|
| **C04 Support inbox** | Tickets from Contact us, disputes, WhatsApp messages inside the free window; Reply, Mark called, Create booking/request, Assign |
| **C07 Plots map** | All plots with zone and H3 overlay; Edit boundary, Override soil, Mark flood-prone |
| **C08 Zones and staff** | Zones = H3 cells + district; invite staff, roles (admin, zone manager, agent, partner, expert) |
| **C09 Crop library** | Edit crops, variants, requirement ranges, spacing, compatibility, short-cycle flags; save → content publish (B-route `content/publish`, admin only) |
| **C10 Care plan builder** | Tasks by stage with organic option first |
| **C11 Rules and test bench** | Weights (`ml/weights.json`), thresholds; run the engine on a test plot and see the ranking and reasons before publishing |
| **C12 Risk calendars** | District windows per threat |
| **C13 Weather and risk centre** | Upcoming risk events by zone for 10 days; draft alerts; false alarm; thresholds; **seasonal outlook entry** (ENSO/IOD/IMD category + text) |
| **C14 Alerts and broadcasts** | Compose to a segment (state, district, zone, crop, stage, channel), schedule, delivery report (push; WhatsApp when enabled) |
| **C15 Templates and voice notes** | Message templates; voice notes after uploads (Part L) |
| **C16 Bookings dispatch** | Board New → Assigned → On the way → Done → Paid; assign nearest available verified partner; reschedule; cancel; mark paid |
| **C17 Partners** | Add, verify, suspend; skills, machines, area, rating, jobs, fees due |
| **C18 Rate cards and fees** | Price per unit per service per zone; platform fee |
| **C19 Setup pipeline** | Board by stage with ₹ value; quote builder (catalogue items, quantities, subsidy lines); share quote link; record payment; next stage |
| **C20 Mandi and buyers** | Import status (exists in Data health), mandi ↔ district mapping fixes, buyers directory |
| **C21 Schemes desk** | Scheme catalogue editor, eligibility rules, application requests by status |
| **C22 Insurance desk** | Enrol/claim requests, deadlines, farmers' policies |
| **C23 Privacy operations** | Data requests with due dates (90 days, aim 7); export and erase (routes exist) |
| **C24 Translations** | Strings per language with missing-key report |
| **C25 Settings and audit log** | Feature flags (auto-send per type, WhatsApp templates, premium), audit log viewer (send console edits to the audit route) |
| **New: Land listings** | Verification queue, verify/reject with note, interests |
| **New: Marketplace** | Listings, orders, stuck orders (no acceptance), seller ledger |
| **New: ML and data** | Data pipeline status (last runs, row counts), model registry (version, metrics, active/baseline), approve a model, drift and realised-vs-predicted charts |
| **New: Subscriptions** | Plans, active subscribers, webhook log (no card data ever) |
| **New: Call list** | Alerts that must be phoned while WhatsApp templates are off (pending item from 15 Dec) |

API routes for these pages are built by the app track first (contracts in `packages/shared/src/api.ts`, merged before the console uses them).

---

## 15. Part L — Later (designed for, not built now)

### 15.1 Uploads: land papers, listing photos, voice notes, Crop Doctor images
- Needs object storage. Free options without a card are limited: Firebase Storage needs the Blaze plan; Cloudflare R2 has a free tier but asks for a payment method. Options for the founder (§17 D3): (a) wait until a card/billing is acceptable and use R2 (10 GB free) via signed upload URLs from the Worker; (b) Google Drive API into a company Drive folder through a service account (15 GB free, rate limits, not designed for apps); (c) small images stored as compressed base64 in Firestore (≤ 1 MB per doc, eats the 1 GiB quota; papers only, never photos at scale).
- The land flow (§11) already has `pending_verification`; uploads add `documents[]` refs and a viewer in the console. Papers are personal data: encrypted at rest by the provider, access only for staff, deleted 30 days after verification unless the owner keeps the listing.

### 15.2 Crop Doctor
- Photo of a leaf → on-device classifier (TFLite, trained on public plant-disease datasets plus our labelled photos) + timeline and weather context → likely issues with confidence and "ask an expert" (booking). Needs uploads for expert review (C26) and labelled data.

### 15.3 Assistant / chatbot with app control
- Hindi/English chat and voice; tools = app actions (open screen, log action, book, ask for plan, read prices) with confirmation before any write; answers grounded in content and the farmer's own data. Candidate free host: Cloudflare Workers AI (daily free allocation). Builds on the existing voice intent matcher.

### 15.4 Outside India
- To discuss. Keep currency, units, languages and place hierarchy data-driven (no India-only assumptions in new code).

### 15.5 Next phase: Centre button becomes the Marketplace
- Centre button becomes Marketplace for farmers and non-farmer buyers (needs UI/UX work). Founder, 16 Dec: kept for the next phase; the current bottom bar stays as it is in this phase.

---

## 16. Data model, API, rules, cron, read/write costs, budget

### 16.1 `packages/shared` changes (**founder OK needed**, step S4, own commit, merged first)
- `logs.kind` += `'feedback'`; harvest fields (`qtyUnit`, `soldNow`, `soldWhere`, `grade`); action/problem fields (`chip`, `qty`, `costRs`, `severity`, `affectedPct`).
- `cropPlans` += `variety?`, `comboId?`, `layout?: { pattern; share; plantCount? }`.
- `recommendations` += `named?: cropId`, `alternatives[]`, `quick[]`, `combos[] { id; label; items: { variantId; share; pattern }[]; totals }`, `modelVersions`.
- New: `listings`, `orders`, `buyers`, `landListings`, `landInterests`, `policies` (sub of farmer), `subscriptions`, `ledger`, `partners` (extend: `available`, `serviceCells`, `upiId`), `bookings` (extend: `broadcastRound`, `offeredTo[]`, `fee`), `setupProjects` (exists), `tickets` (exists), `zones` (exists), `agentTasks` (exists).
- `serviceRequests.type` += `organic_help`, `export_help`.
- Roles += `partner`, `buyer` (agent exists).
- ML interfaces in `packages/shared/src/ml/`: `suitability.ts`, `yield.ts`, `price.ts` (wraps `forecast.ts`), `risk.ts`, `profit.ts`, `combo.ts`, `next.ts`, plus `layout.ts`.

### 16.2 Firestore rules + tests (same change as each collection)
- `listings`: seller writes own; public read through the Worker mirror only (clients cannot list all listings).
- `orders`: buyer creates; seller in `offeredTo` can accept via transaction; contact fields readable by the two parties only after `status == 'accepted'`.
- `bookings`: farmer creates; partner in `offeredTo` can accept; partner updates status forward only; farmer cancels before assigned.
- `landListings`: owner writes own while pending; staff verify; public fields served by the Worker.
- `subscriptions`, `ledger`, `users.entitlements`: Worker/staff only.
- Rules tests for every allow and deny above.

### 16.3 Worker API (new routes, Zod contracts in `api.ts`)
`GET /v1/places/locate` · `GET /v1/weather/:cell` (extend) · `POST /v1/plans/request` (extend with `named`) · `GET /v1/ml/cell/:cell` (features for display, no personal data) · `POST /v1/bookings/:id/broadcast` · `POST /v1/orders/:id/cascade` · `GET /v1/market/catalogue?cell=` · `GET /v1/land/listings?district=` · `POST /v1/land/:id/verify` (staff) · `POST /v1/razorpay/webhook` · `POST /v1/content/publish` (admin) · `GET /v1/admin/ml` · `POST /v1/admin/outlook` · admin routes for every console page in §14.

### 16.4 Cron (5 triggers, all used — do not add a sixth)
- The `*/5` trigger becomes a **dispatcher**: each run does `weatherScan` (existing) and then, with the remaining budget, `bookingCascade` and `orderCascade` (advance rounds whose timer expired; ≤ 20 items per run).
- `*/10` (`alertSender`) also sends broadcast batches (C14).
- `daily` (02:30 IST) adds: listings expiry, ledger weekly statements (Mondays), `ml_runs` roll-up, outlook refresh (fetch ENSO index monthly).
- Heavy data builds (SoilGrids, POWER, DEM, district crop stats) run **offline** from `ml/pipelines/` on the founder's PC and upload results to D1 with `wrangler d1 execute --file` (resumable, ≤ 90k rows per file like 1.1 backfill).

### 16.5 Read/write costs (state in each PR)

| Screen / action | Firestore reads | Writes |
|---|---|---|
| Home | 1 (unchanged) | 0 |
| Crop detail weather/risk | 0 (same cell as home) or 1 | 0 |
| Map search | 0 (Worker + KV) | 0 |
| Plan request / view | 1 (recommendation) | 1 |
| Log action/problem/harvest/feedback | 0 | 1 each |
| Market catalogue | 0 (Worker + D1 mirror) | 0 |
| Place order | 0 | 1 (+1 per accept transaction) |
| Seller / partner open jobs | 1 listener (open items only) | 1 per status change |
| Booking create + status | 1 listener on open booking | 1 + 1 per status |
| Land browse | 0 (Worker + D1 mirror) | 0 |
| Partner availability toggle | 0 | 1 |

### 16.6 Free-tier budget check (to recompute in S4)
- Firestore 50K reads/day: at 3,000 daily farmers × ~3 reads + partners/sellers listeners (~500 × ~20 updates) + console (~5 sessions × 500) ≈ 22K/day. OK; early warning at 35K stays.
- Firestore 20K writes/day: logs, bookings, orders and home rebuilds ≈ 8–12K/day at 3,000 farmers. Watch `homeBuilder` (already the biggest writer).
- Workers 100K requests/day: catalogue, land browse, places locate and cascades add ≈ 20–30K/day at 3,000 farmers. OK.
- D1 free: 5 GB storage, 5 M rows read/day, 100K rows written/day. `cell_features` for launch states ≈ 50–100K rows (fine); all-India build must be written over several days.
- FCM is free; ringing pushes need a high-priority channel but no paid service.

---

## 17. Decisions for the founder to confirm

| Id | Decision | Recommendation |
|---|---|---|
| **D1** | Where ML models run | **Hybrid, all free (§6.6):** the Cloudflare Worker runs the full plan with fresh data when online; the phone runs the same JSON models from the content bundle for instant re-scoring and offline use; TFLite on the phone later for Crop Doctor; Workers AI free allocation later for the assistant. No paid ML hosting |
| **D2** | Allow Python in a new `ml/` folder (training only, never deployed) and add an `ml` lane; train on the founder's PC, Kaggle or Colab (free) | Yes, owned by the app track |
| **D3** | Storage for uploads (Part L) | Defer; decide between R2 (needs a payment method) and the Drive workaround when land papers are needed |
| **D4** | Razorpay premium: which features, and Google Play Billing policy | Decide the premium list; check Play policy before building; keep all safety features free |
| **D5** | Margin collection | Manual weekly settlement by UPI in this phase; gateway split later |
| **D6** | Partner app inside the same APK (role-based) vs a separate app | Same APK, role `partner` |
| **D7** | Buyers in the marketplace: any signed-in user | Yes, with consent and village; no exact farmer location shown |
| **D8** | Land listings show village-level location only until the owner accepts an interest | Yes |
| **D9** | Cascade radii and timers (village → ~10 km → ~20 km → ~40 km; 30 min marketplace, 10 min bookings) | As proposed, values in content so they can change |
| **D10** | Data sources in §6.3 | Approve the list; each gets a probe step before use |
| **D11** | Order of milestones (§3) | M0 → M1 → M2 → M3 → M4 → M5 → M6 |
| **D12** | Free-text place search beyond LGD (hamlets, landmarks) | Not now (Nominatim policy); LGD + PIN + GPS only |
| **D13** | Merge PRD Phase 2 + 3 into this phase and update PRD/TRD/STEPS | Yes, in S4 |

---

## 18. Ordered build steps with acceptance criteria

Step ids continue the existing series. **app** = Claude Code (`track/app`), **console** = Antigravity (`track/console`). Every step: `pnpm typecheck && pnpm lint && pnpm test` (+ `test:rules` when rules change) + `pnpm check:lane`; read/write cost in the PR; en + hi strings; screenshots before merge for app UI steps.

### M0 — Fix and show

**[ ] S4 Docs and shared models for Phase 2 (app, founder OK needed)**
- Update PRD §4A, TRD §1A/§7/§9.1, `coordination/STEPS.md`, `lanes.json` (`ml/` lane), and §16.1 shared models, one commit for docs, one for shared.
- AC: all schemas have Zod tests (valid + invalid fixtures); existing tests still pass; `check:lane` shows the founder-gated warnings only.

**[ ] A19 Button routing bug (app)**
- §4.1.
- AC: the founder's list of buttons each has a navigation test that failed before and passes after; release APK checked on the emulator for each button (screenshots).

**[ ] A20 Weather and risk on Crop detail and Plot detail (app)**
- §4.2; `GET /v1/weather/:cell` extension (B-side in the same step, app lane).
- AC: with the emulator farmer (wheat + mustard) the crop section shows 10 days and per-day risk matching `cropRisk` unit tests (≥ 6 cases incl. flowering + heavy rain = High); 0 extra reads when the plot cell equals the home cell (Firestore debug log); 1 read otherwise; offline shows cached days with the banner; speaker reads the top risk and steps in hi and en.

**[ ] D8 Place coordinates (app)**
- §5 step 1–2: extend `scripts/places-osm.ts` output with sub-district and PIN centroids; `GET /v1/places/locate`.
- AC: every village of a fixture district returns coordinates (exact or `approx`); route tests for all four kinds; KV reads 1 per call; coordinates never logged (scrubber test).

**[ ] A21 Map search bar on every map (app)**
- §5 step 3 on Mark land, Add plot, Edit boundary (A34), Land forms.
- AC: typing "baliya" / "बलिया" finds Ballia and flies the camera there (component test with a mocked Camera); village pick zooms to 15, district fits bbox; `approx` chip shown; works offline for a loaded district.

### M1 — Data and baseline models

**[ ] D9 Data probes (app)**
- One probe per source in §6.3: licence, endpoint, rate limit, sample, coverage for launch states; notes in `ml/README.md`.
- AC: a table of sources with status (usable / not usable / needs founder action); sample files committed under `ml/samples/` (≤ 1 MB each).

**[ ] M1 Feature pipelines and feature store (app, `ml/` lane after S4)**
- `ml/pipelines/`: SoilGrids, POWER, DEM → `cell_features`; district crop stats → `district_crop_stats`; outlook history. D1 migration `0003_ml.sql`.
- AC: pipelines are resumable and idempotent; launch-state build produces rows for every cell with a plot plus one ring; row counts and missing-value rates printed; D1 upload in files ≤ 90k rows; no personal data in any output (test that scans columns).

**[ ] M2 Baseline models behind interfaces (app)**
- `packages/shared/src/ml/*` baselines for M-SUIT, M-YIELD, M-RISK (outlook-adjusted), M-PROFIT; M-PRICE wraps the existing forecast.
- AC: unit tests with fixtures (flood-prone kharif plot, rainfed plot, rabi wheat region, Northeast region from TRD §10.1) give stable rankings and reasons; every output has range + reasons + `modelVersion`; Worker CPU for a 20-crop ranking < 5 ms in the benchmark test.

**[ ] B15 Engine 2.0 in the plan routes (app)**
- `recommend.ts` uses the ML interfaces; stores `modelVersions`; reasons in hi/en.
- AC: existing plan route tests pass; new fixtures produce `alternatives`/`quick` arrays (empty until D steps add content); approval flow unchanged.

**[ ] C12 Content for Phase 2 (console)**
- New content files with `PLACEHOLDER`: crop requirement ranges, `compatibility.json`, `combos.json`, `livestock.json`, `organic.json`, `exports.json`, `fees.json`, `ml/weights.json`, short-cycle flags, rotations, outlook factors.
- AC: bundle builder validates every new file (Zod from S4); every record has `PLACEHOLDER` or `_verifiedBy`; Content page counts them.

**[ ] M3 Training scaffolding and first trained model (app)**
- `ml/train/` + `ml/eval/` + `ml/export/`; train M-YIELD on district crop stats (first candidate), backtest against the baseline.
- AC: reproducible run from a clean checkout (documented command); report in `ml/eval/reports/`; exported JSON model loads in the TS evaluator and matches Python predictions within 1e-6 on 100 samples; the baseline stays active unless the report shows it wins **and** the founder approves.

**[ ] K1 ML and data console page (console)**
- §14 "ML and data" + outlook entry in C13.
- AC: shows pipeline runs, model registry, active vs baseline, approve button (admin only, audit row).

**[ ] M5 Shared TS evaluator and parity (app)**
- `packages/shared/src/ml/evaluate.ts` for JSON tables and tree ensembles (§6.6), `pnpm ml:parity`.
- AC: parity with Python within 1e-6 on 1,000 rows; invalid model JSON falls back to the baseline (test); a 20-crop ranking takes < 5 ms on CI (benchmark test).

**[ ] M6 Serve models in the Worker from KV (app)**
- §6.8 stage 6: load the model per isolate by `modelVersion`, plan route uses it, CPU guard, fallback to the baseline on error.
- AC: route tests with a fixture model; the fallback path sets `baselineUsed`; no personal data in `ml_runs` (column scan test).

**[ ] M7 On-device models and offline fallback (app)**
- §6.8 stages 7–8: models in the bundle (not `serverOnly`), re-scoring on Plan/Layout/Projection screens, cell features copied into the recommendation doc, offline labels showing the data date.
- AC: with network off, sliders and own costs re-score instantly from the cached bundle; phone and Worker give the same score for the same input (shared fixture test); the bundle grows ≤ 2 MB in total for models.

**[ ] M8 Monitoring, drift and outcomes (app) + K1 extension (console)**
- §6.8 stage 10: `ml_runs` daily upsert, weekly drift histograms in the `daily` cron, realised-vs-predicted after harvests, feedback per model version on the ML page.
- AC: one `ml_runs` row per model per day (test); a drift flag fires on a shifted fixture distribution; the ML page shows coverage of predicted ranges once harvest fixtures exist.

### M2 — Plan the season 2.0

**[ ] M4 Combo search and layout (app)**
- `ml/combo.ts` (M-COMBO) and `layout.ts` (§7.4–7.5).
- AC: unit tests: never pairs an `avoid` pair; respects water and minimum share; returns 3–6 combos; layout GeoJSON areas sum to the plot area ± 1%; plant counts match spacing.

**[ ] A22 Plan screens 2.0 (app)**
- §7.1–7.3 and §7.6: tabs, alternatives with differences, quick crops, combo cards, compare.
- AC: emulator farmer sees all four tabs with placeholder content; "Better than your choice" never shows a crop with lower risk-adjusted profit (test); screen reader reads card summaries; reads as in §16.5.

**[ ] A23 Layout screen and Start season with combos (app)**
- §7.5; Start season creates one plan per crop with `comboId` and `layout`.
- AC: sliders keep the sum fixed; map draws strips/dots with icon + word; created plans show on Home carousel; 1 write per plan.

### M3 — Crop loop

**[ ] A24 Logs: action, problem, harvest, feedback (app)**
- §8.1–8.3.
- AC: each log writes exactly 1 doc; harvest can close the plan; feedback appears after last harvest; costs flow into My actual costs; offline writes sync later (existing pattern).

**[ ] A25 Plan next season (app) + B16 M-NEXT (app)**
- §8.4.
- AC: after a harvested wheat plan the shortlist puts a legume/oilseed first when content says so (fixture); the flow pre-fills the plot and season.

**[ ] A26 Organic toolkit (app)**
- §8.5.
- AC: recipes render from content with Listen and Share; "My move to organic" adds tagged tasks to the care plan; request `organic_help` sends the existing email.

### M4 — Services and partners

**[ ] B17 Bookings API + broadcast + cascade (app)**
- §10.1 Worker side; dispatcher in the `*/5` cron; FCM high-priority channel.
- AC: tests: broadcast picks only available verified partners in range; first accept wins under concurrent accepts (emulator transaction test); radius widens on timeout; falls back to dispatch after the last round; ≤ 50 subrequests per run.

**[ ] A27 Booking flow for farmers (app)**
- §10.1 app side; price estimate; live status; cancel; rate.
- AC: full flow on the emulator with a test partner; 1 listener on the open booking only; cancel rules enforced by rules tests.

**[ ] A28 Partner mode (app)**
- §10.2; ringing notification channel; availability; earnings.
- AC: ringing push on the emulator (screenshot/video); accept moves to My jobs; status buttons forward only; earnings sum matches the ledger fixture.

**[ ] A29 Setup catalogue and project screen (app) + C16–C19 (console)**
- §10.3; console dispatch, partners, rate cards and fees, setup pipeline.
- AC: farmer sees stages and quote lines written by the console; accept quote writes 1 doc; console boards paginate.

**[ ] A30 UPI pay (app)**
- §12.1.
- AC: intent string unit-tested (amount, ref, encoding); QR renders; "I paid" and "Payment received" update status; no gateway SDK in the bundle.

### M5 — Markets and land

**[ ] B18 Marketplace API (app)**
- Listings D1 mirror (non-personal fields), catalogue route, order cascade in the dispatcher.
- AC: catalogue never returns phone, name or exact coordinates (test); cascade rounds village → k1 → k2 → k4 → team; accept is a transaction.

**[ ] A31 Sell my produce, catalogue, orders, byproducts, buyers near me (app)**
- §9.1–9.3; buyer onboarding (role `buyer`).
- AC: seller lists in ≤ 5 taps from a running crop; buyer orders; seller gets a push and accepts; contact shown only after accept (rules test); 0 Firestore reads for the catalogue.

**[ ] A32 Export section (app)**
- §9.4.
- AC: "Your land suits this" badge uses M-SUIT with the content threshold (unit test); `export_help` request works.

**[ ] B19 + A33 Land listings and interests (app) + console Land page (console)**
- §11.
- AC: listing saved as pending; console verify makes it public; public route returns only public fields (test); pin at village centroid; interest → owner accept → contact visible to both (rules test); land request types still work.

**[ ] A34 Edit boundary and crop variety (app)**
- AC: boundary edit recomputes area, centroid, H3 cell and geohash (existing geo tests extended); variety saved on running crops.

### M6 — Reach, money, console

**[ ] A35 Add my policy, nominate someone (app)**
- AC: policy reminders scheduled locally; nomination creates a `dataRequests` record; both included in export and erasure.

**[ ] A36 Field agent mode + group onboarding (app)**
- PRD §6.8.
- AC: agent cannot save a farmer without a consent record (rules test); group onboarding pre-fills village; visit logs write 1 doc.

**[ ] A37 More languages (app) + C24 Translations (console)**
- AC: language picker shows pa, mr, gu, bn, as; missing keys fall back hi → en; parity report lists gaps.

**[ ] B20 + A38 Razorpay premium (app, founder OK needed after D4)**
- §12.2.
- AC: webhook signature test (valid/invalid); entitlements written only by the Worker (rules test); premium-gated screens show an upgrade card; safety features never gated (test list).

**[ ] Console K2 … K8 (console)**
- C04, C07, C08, C09–C11, C13–C15, C20–C25, Marketplace, Subscriptions, Call list (§14), one step per page group, each with its API contract merged first.
- AC per page: loads with paginated reads (state the count), role guard tested, en/hi strings, audit row for every write.

## 19. Founder to-dos
1. Confirm decisions D1–D13 (§17).
2. Keep the data.gov.in key only in `ml/.env` and Wrangler secrets (never paste it in chat or commit it); register for ICRISAT DLD downloads and a Kaggle account (phone-verified) for free training.
3. List the exact buttons that land on the dashboard (§4.1).
4. Give the Esri key (satellite) and the team phone number (still pending from 15 Dec).
5. Verify PLACEHOLDER content as it is added (crop ranges, compatibility, combos, livestock, organic recipes, exports, fees, weights); keep using the console Content page.
6. Decide the premium feature list and share the Razorpay keys (test mode first) when D4 is approved.
7. Recruit the first partners (workers, machine owners, drone operator, experts) per zone and their UPI IDs; set rate cards and fees.
8. Decide on uploads storage when land papers are needed (D3).
