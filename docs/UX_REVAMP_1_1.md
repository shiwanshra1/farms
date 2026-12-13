# UX_REVAMP_1_1.md — Anvaddya Farms 1.1: pastel redesign, pan-India places and mandi data, price forecasts, returns and suggestions

**For:** the coding agents working in `github.com/shiwanshra1/farms` (Claude Code = **app** track, Google Antigravity = **console** track).
**Written:** 13 Dec 2026, from the founder's feedback on the first release APK (A18).
**Status:** approved by the founder on 13 Dec 2026 (decisions D1–D8 as recommended; D9: the console agent changes `packages/tokens` in C9 and the app mocks the colours until it is merged; S3 pre-approved).

> **Agent: read this first.** Every rule in `AGENTS.md` still applies: one step, then stop; lanes; `pnpm typecheck && pnpm lint && pnpm test` (+ `pnpm test:rules` when rules change) + `pnpm check:lane`; no paid services; i18n for every string (en + hi); tap targets ≥ 56 dp; personal data only in Firestore; no secrets in the repo. Where this file says **founder OK needed**, stop and ask before editing that path.

---

## 0. Contents

1. What the founder asked for (in one list)
2. What stays exactly as it is
3. Design system 1.1 (pastel)
4. Navigation and screen map
5. Screens, one by one
6. Pan-India places: state → district → sub-district → village, pincode and GPS
7. data.gov.in and other datasets: what to use, ids, how to call them
8. Pan-India mandi prices
9. Price forecast ("when will prices rise")
10. Crop projection: growth, investment, output and return
11. Suggestions engine
12. Data model, API, rules, read/write costs
13. Free-tier budget check
14. Decisions for the founder to confirm
15. Ordered build steps with acceptance criteria
16. Founder to-dos
17. Image-generation prompts (reference only)

---

## 1. What the founder asked for

**UI and UX changes**
1. **Home** becomes a swipeable **crop carousel** (`01 / 05`): one card per crop per farm. Each card shows the **animated plant at its growth stage**, a **live pastel sky** behind it (sun, clouds, rain, night) with temperature, wind and humidity, and **countdowns** to the next spray, fertiliser and irrigation.
2. **Crop detail** (tap a card): farm top view (the satellite outline of the plot), stage timeline, stats, upcoming tasks, projection (§10) and suggestions (§11).
3. **Navigation:** hamburger top-left (profile, settings, everything else), alerts bell top-right with an unread badge, bottom bar with **Home, Mandi, [raised centre camera], Seva, More**. The camera opens the Crop Doctor *Coming soon* screen for now.
4. **Seva:** a cleaner, prettier card grid.
5. **Profile:** many more sections (§5.8).
6. **Remove the Firestore check and every developer option** from the release app.

**New features**
7. **Pan-India mandi prices:** every state, district and mandi that reports to Agmarknet, not only the launch districts.
8. **Price projection** when the farmer taps a crop: expected price for the next 6 months, and the month when prices are likely highest. Simple statistics now, an ML model later behind the same interface.
9. **Sell land** and **Buy or lease land** request forms in Seva (handled offline by the team, like the other service requests).
10. **Search your place:** the farmer can find his state, district, block/tehsil and **village** anywhere in India, by typing (Hindi or English), by PIN code, or from GPS.
11. **Projection for the crops he has planted:** stage dates, harvest date, expected yield, **investment vs output (₹)**, best month to sell.
12. **Suggestions:** short, actionable nudges (sell or hold, what to sow next, tasks due, weather, schemes).

**Look:** pastel **green + white** background with **blue** accents; illustrated and animated; **no real photos** for now. (An earlier draft prompt said "keep the existing theme"; the pastel style replaces it.)

**Extra ideas the founder added (13 Dec, second message)**
13. **Crop health score** (0–100) on every crop card and in Crop detail (§10A).
14. **Hindi voice button** for spoken questions (§5.9).
15. **Harvest-earnings estimate** on every crop card (§10, §10A).
16. **Share prices to WhatsApp** from Mandi and Crop price (§5.5).
17. **Short-range price view:** a 90-day daily price chart with a 30-day projection labelled "Estimate", next to the 6-month seasonal view (§9.1A).
18. Profile sections he listed: My farms, My crops, family and land documents, bank and UPI, schemes applied, language, notifications, help, privacy and data rights (export, delete), app version (§5.8).
19. Land requests go to the console's request queue **and** by email (§5.7, C11).

**Working rule for this revamp:** for **every UI step** (U1–U10), take a screenshot of each new or changed screen on the Android emulator, in hi and en (`adb exec-out screencap -p > docs/screens/<step>-<screen>-<lang>.png` on the track branch), and show them to the founder in the hand-off note **before** the step is merged. For U1, show the release build's More tab with no dev entry.

## 2. What stays exactly as it is

Login (Google, WhatsApp), language choice, consent (DPDP), the **farm map top-view selection and Walk the boundary**, insurance screens, scheme finder, service request emailing, the content bundle, the Worker and the cron jobs. Restyle these screens with the new tokens only; do not change their logic.

---

## 3. Design system 1.1 (pastel)

### 3.1 Style in one paragraph
A premium, calm farming app. Very light mint-white background, white cards with a thin pale border and 20 dp radius, soft airy shadows, pale icon tiles with thin line icons, **blue for actions and links**, **green for growth and "good"**, navy text, grey secondary text. Pastel accents only for status. Bold geometric headings, small numbered labels (`01`), tiny uppercase grey tags in card corners (`WHEAT · DAY 42`), `Explore →` text links. Curved top header with greeting and location pin, bell on the right, bottom bar with a raised round centre button. Hindi first with small English below where both are shown. Big touch targets, a lot of white space.

### 3.2 Tokens (replace the palette in `packages/tokens/src/colors.ts`; **console lane**, see step C9)

| Token | Hex | Use |
|---|---|---|
| `bg` | `#F3FAF6` | App background (mint-white) |
| `bg.alt` | `#F4F8FD` | Alternate sections, sheets (blue-white) |
| `card` | `#FFFFFF` | Cards |
| `border` | `#D6E4F5` | 1 px card border |
| `border.green` | `#CFE8DA` | Borders on growth cards |
| `primary` (blue) | `#1E88E5` | Buttons, links, selected tab, centre button |
| `primary.soft` | `#E8F1FC` | Icon tiles, chips, selected rows |
| `primary.dark` | `#1565C0` | Pressed state |
| `leaf` (green) | `#2E9E62` | Growth, "good", positive change |
| `leaf.soft` | `#D5F0E0` | Mint pastel: healthy, done |
| `sun` | `#FFF3C4` | Butter yellow: sunny sky, "soon" |
| `peach` | `#FFE4CC` | Peach: due today, attention |
| `lavender` | `#E6E3F5` | Cloud sky |
| `rain` | `#DCEBFA` | Rain sky |
| `night` | `#2B3A67` | Night sky |
| `text` | `#0F172A` | Navy body text |
| `text.muted` | `#64748B` | Secondary text |
| `danger` | `#D64545` | Real danger only (with an icon and a word, never colour alone) |
| `danger.soft` | `#FDE2E2` | Danger background |

Radius: card 20, tile 14, chip 999, button 16. Shadow: `0 4 16 rgba(30,136,229,0.08)` (Android `elevation: 2`). Spacing scale stays. Fonts stay Noto Sans + Noto Sans Devanagari (Bold for headings, 700; numbered labels Medium, letter-spacing 1). Contrast: every text/background pair ≥ 4.5:1 (navy on pastel passes; never white text on pastel).

### 3.3 Components (app lane, `apps/mobile/src/components/`)
Restyle the existing ones (Card, BigButton, IconWord, Badge, Chip, EmptyState, Skeleton, OfflineBanner, ComingSoon) and add:
- `CurvedHeader` — greeting ("नमस्ते, {name}"), location pin + village/district, bell with badge, hamburger. A curved bottom edge (SVG path), background `primary.soft` → `bg` gradient.
- `BottomBar` — 4 tabs + raised 64 dp circular centre button (`primary`, camera icon, label "फ़सल डॉक्टर / Crop doctor" under it).
- `NumberTag` (`01`), `CornerTag` (`WHEAT · DAY 42`), `ExploreLink` (`देखें → / Explore →`).
- `IconTile` — 56 dp pale tile + line icon + word (Seva grid, profile rows).
- `PagerDots` + `Counter` (`01 / 05`).
- `Countdown` — "स्प्रे 3 दिन में / Spray in 3 days" with a small ring showing days left out of the task interval.
- `WeatherChip` — icon + value + unit (temperature, wind, humidity, rain %).
- `SkyScene` — the animated sky (see 3.4).
- `StatTile` — label, big value, small delta with arrow + word (never colour alone).
- `Sparkline` and `ForecastChart` (react-native-svg, already installed).

Every card keeps its **SpeakerButton** (AGENTS.md accessibility rule).

### 3.4 Illustration and motion
- **No photos.** Crops, soils, services and empty states are flat pastel illustrations in one style (SVG, inline, like the existing `features/crops/art/plantArt.generated.ts`). Re-colour the existing plant art to the new palette; keep its stage layers.
- **Sky states** from `home.weather.days[0]` + IST time: `sunny` (butter glow + slow sun pulse), `cloudy` (lavender clouds drifting), `rain` (pale blue streaks), `storm` (darker lavender + rain, plus a danger chip if a risk alert is active), `night` (navy + a few stars, moon). Extend `skyFor()` in `features/crops/art/scene.ts`.
- **Motion** with `react-native-reanimated` (installed): plant sway ±2° over 3 s, clouds drift, rain loop, pager parallax (sky moves at 0.5× the card). Respect **Reduce motion** (`AccessibilityInfo.isReduceMotionEnabled`): show static frames. Animations must hold 60 fps on a low-end phone; no Lottie/Rive dependency in 1.1.

---

## 4. Navigation and screen map

Replace the current Today icon grid with an expo-router **tabs** group. Keep every existing route path working (deep links from push and WhatsApp point at them).

```
app/
  (tabs)/_layout.tsx        Tabs + custom BottomBar
  (tabs)/index.tsx          Home (crop carousel)           ← was app/today.tsx (keep /today redirecting here)
  (tabs)/mandi.tsx          Mandi (pan-India)              ← wraps app/mandi/index.tsx
  (tabs)/scan.tsx           Centre button → /soon/crop_doctor (no screen of its own)
  (tabs)/seva.tsx           Seva grid                      ← was app/seva.tsx
  (tabs)/more.tsx           More (everything else, release-safe)
  menu.tsx                  Hamburger sheet (modal presentation): profile card + same list as More
  crop/[planId].tsx         Crop detail (redesigned)
  crop/[planId]/projection.tsx  Investment and return
  mandi/[commodity].tsx     Crop price + forecast         (trend.tsx stays as the detail of one mandi)
  places/search.tsx         Village / place search (used by onboarding and profile)
  land/sell.tsx, land/buy.tsx  Land request forms (reuse request.tsx form parts)
  inbox.tsx                 Alerts (bell)
  dev/*                     DEV ONLY (see U1)
```

**Bottom bar:** Home (`home-variant-outline`), Mandi (`store-outline`), centre camera (raised), Seva (`hand-heart-outline`), More (`dots-horizontal`). Icon + word on every tab. Selected = `primary` icon + word + a 4 dp pill under it.

**Hamburger (menu.tsx):** profile card (name, village, district, farmer ID short code, "Edit →"), then: My farms, My crops, My requests, Schemes, Insurance, Language, Notifications, My data and privacy, Help and contact, About, Sign out.

**More tab:** the same list as the hamburger minus the profile card, plus every *Coming soon* entry from `features/me/soon.ts` grouped under "Coming soon". **Never** a dev or Firestore entry (U1).

---

## 5. Screens, one by one

Cost notes are Firestore reads per open. "Cache-first get" = `get({ source: 'cache' })` then server only if missing.

### 5.1 Home (F10 → H01) — **1 read** (the `home` doc, live), as today
Layout top to bottom:
1. `CurvedHeader`: hamburger · "नमस्ते, Ramesh" · pin + "Rasra, Ballia" · bell (unread count from the existing badge listener).
2. **Crop carousel** (horizontal pager, snap, full width minus 24 dp, peek 16 dp of the next card). Counter `01 / 05` top-right of the card. One card per **active crop plan**, ordered by next due task. Card height ~ 62% of the screen.
   - Background: `SkyScene` for the plot's weather cell (all plots of a farmer currently share the home weather cell; if plots are in different H3 cells, show the home cell and a small "weather for {village}" caption — per-plot weather is a later step).
   - Weather chips over the sky: temperature now/max, wind km/h, humidity %, rain chance %.
   - Plant illustration at the current stage (`plantScene({progress: day/totalDays, stageArt})`), swaying.
   - Top-left of the card: **health score** ring (§10A, e.g. "82 · अच्छा / Good", word + number, never colour alone).
   - Bottom white panel: `CornerTag` "WHEAT · DAY 42", crop name (hi big / en small), plot name + area in local unit (acre beside it), stage name + progress bar with **% grown**, "**42 days since sowing · 78 days to harvest**", **harvest-earnings estimate** ("अनुमानित कमाई ₹38,000–₹46,000 / Expected earnings", from `home.crops[].earnings`, with an "estimate" chip), **3 countdowns** (next spray, next fertiliser, next irrigation) from `computeTasks(...)` on device. Missing kinds are hidden, not shown as "0".
   - `Explore →` opens Crop detail.
   - Empty state (no crops): illustrated card "अपनी पहली फ़सल जोड़ें / Add your first crop" → existing add-crop flow; if no farm yet → mark land.
3. **Suggestions strip** (top 3 from `home.suggestions`, §11): small cards with icon tile, one line, action link.
4. **Weather risk banner** if `home.weather.risk` or `topAlert` (existing logic), peach or danger style with icon + word.
5. **Mandi nudge** card (existing `priceNudge`, now from the forecast, §9).
6. Quick tiles row: My farms, Schemes, Insurance, My requests.

### 5.2 Crop detail (F19 → H02) — 1 cache-first get of the plan + 1 of the plot (both usually cached)
- Hero: `SkyScene` + plant (same as the card), big.
- **Farm top view:** the plot outline on the existing MapLibre satellite view (reuse `PlotMap`), non-interactive, tap → plot detail.
- **Stage timeline:** horizontal stepper of the variant's stages with dates (sow date + stage offsets), current stage highlighted, `StatusTimeline` restyled.
- **Stats (StatTile grid 2×3):** days since sowing, days to harvest, % grown, area, expected yield (range), **health score** with its 3 biggest reasons ("2 tasks late", "rain risk Fri", "on schedule").
- **Upcoming tasks:** next 5 tasks with date + countdown, "Done" button (existing log write).
- **Projection card:** expected cost, expected income range, expected profit, best month to sell (§10) → `Explore →` opens `crop/[planId]/projection`.
- **Suggestions** for this crop (filter `home.suggestions` by planId).
- Speaker button reads: crop, stage, next task, projection one-liner.

### 5.3 Projection (new, H03) — 0 Firestore reads (Worker: 1 call, cached 12 h on device)
- Big numbers: Investment (₹), Expected output (qtl, range), Expected income (₹, range), Expected profit (₹, range), Break-even price (₹/qtl), MSP (if the crop has one).
- `ForecastChart` for the harvest window with the expected price band.
- "Best time to sell: Mar–Apr (likely +8% over harvest month)" with a **"not a promise"** note.
- Cost breakdown (seed, fertiliser, pesticide, labour, irrigation, machinery, other) from content, each editable by the farmer ("My actual costs", step U9). Edited values replace defaults in the calculation.

### 5.4 Mandi (F31 → M01) — 0 Firestore reads (Worker + D1)
- Location bar: State ▾ · District ▾ (default: the farmer's district) · "Change" opens the place picker limited to districts with mandis.
- Mandi chips (horizontal): every mandi in the district that reported in the last 30 days, sorted by latest report date.
- Commodity list for the chosen mandi: illustration tile, name (hi/en), modal price ₹/qtl, min–max, date, 14-day change with arrow + word, "Explore →".
- Search box for commodity across the district.
- My crops first (pinned) when they trade in that mandi.

### 5.5 Crop price (new, M02) — Worker only
Tap a commodity → `mandi/[commodity]?district=&market=`:
- Today: modal price, range, date, mandi.
- **Forecast chart:** last 12 months (monthly medians) + next 6 months forecast band (P10–P90) + mid line; the highest expected month labelled.
- "When will prices rise?": one sentence, e.g. "Prices here usually rise in **March**; expected ₹2,350–₹2,600 (today ₹2,150)." plus probability "7 out of 10 past years were higher in March than in December".
- Toggle **"90 days" / "1 year"**: the 90-day view shows daily modal prices for the last 90 days + a 30-day projection line with a band, labelled **"Estimate"** (§9.1A); the 1-year view is the monthly chart above.
- Nearby mandis in the district (and best 3 in the state) for the same commodity today.
- MSP line on the chart if the commodity has an MSP.
- **Share to WhatsApp** button (icon + word): opens the Android share sheet (React Native `Share`) with prefilled text, e.g. "गेहूँ, रसड़ा मंडी, 13 दिसंबर: ₹2,150/क्विंटल (₹2,050–₹2,250). अनुमान: मार्च तक ₹2,350–₹2,600. — Anvaddya Farms <Play link>". Prices only: never the farmer's name, phone or location. The Mandi list rows get the same action (long-press menu) to share one price.
- Footer: data source "Agmarknet via data.gov.in", last updated, "not a promise".

### 5.6 Seva (F24 → S01)
Large card grid, **2 columns** (each card: pastel illustration or icon tile, name hi/en, one-line description, `Explore →`), grouped with section titles:
- **Get help on the farm:** Labour, Equipment, Drone spray, Expert visit.
- **Build your farm:** Drip irrigation, Integrated farm, Hydroponics, Farmhouse.
- **Land (new):** Sell land, Buy land, Lease land (in / out).
- **Paperwork:** Scheme help, Insurance help.
- **Coming soon:** existing soon entries for seva.
Each tile → existing `request.tsx` with `type` preset, or the land forms (§5.7).

### 5.7 Land requests (new, S02, S03) — writes 1 `serviceRequests` doc + the existing email
Fields (all optional except type and phone, which come from the existing form):
- **Sell land / Lease out:** pick one of my plots *or* place picker (village) · area + unit · expected price (₹ total or ₹/acre/year for lease) · water source · road access (yes/no) · documents ready (yes/no/not sure) · details (≤500).
- **Buy land / Lease in:** place (district or village, can pick several up to 3) · area wanted (min–max) · budget (₹) · purpose (farming / farmhouse / other) · by when · details.
Location: GPS pin (the existing Request a service location capture) plus the optional place picker. A clear note: "Our team will call you. We do not publish your land or number." Nothing is shown to other farmers in 1.1 (no marketplace). Each request appears in the console's **Requests** queue for staff (C11) and is emailed to the founder (existing B11 email). Uses the existing `serviceRequests` flow, email template and rate limit.

### 5.8 Profile and settings (F36 → P01) — 2 reads (as today) + cache-first plots/plans
Sections (rows are `IconTile` + word + value + chevron):
1. **Me:** name, phone (masked), language, village/district (place picker), photo = illustrated avatar choice (no upload).
2. **My farms:** list of plots (name, area, soil, water) → plot detail; "Add farm".
3. **My crops:** active and past plans with status and harvest date.
4. **Family and land documents:** *Coming soon* tile (uploads need Firebase Storage, which is not allowed); until then the text fields below.
5. **Farm records (new, optional fields on `farmers`):** Kisan ID / AgriStack farmer ID (text), land record number (khasra/khatauni, text, per plot), Kisan Credit Card (yes/no), PM-KISAN enrolled (yes/no). Each optional, each covered by the core purpose "account and advisory" — **founder to confirm** (§14 D7) and add to PRD §10 + export/erasure.
5. **Family and nominee:** nominee name + phone (already in the model).
6. **Bank and UPI:** UPI ID (optional, text, for future payouts). **Bank account details: Coming soon** in 1.1. The founder asked for bank details; the recommendation (D7) is to wait, because storing account numbers is high-risk under DPDP and nothing in 1.1 pays farmers yet. If the founder decides to collect them now, store only bank name, IFSC and the **last 4 digits** of the account, never the full number.
7. **Schemes applied:** the farmer's scheme and insurance help requests with status (existing `serviceRequests` of those types).
7. **Documents:** *Coming soon* (no Firebase Storage).
8. **Notifications:** alert channels (existing), quiet hours (new, local only), daily reminder time (existing 07:00, now editable, local only).
9. **App:** text size (normal / large), reduce motion, units (local unit / acre), voice read-out on/off — all **local** (AsyncStorage), no Firestore.
10. **My requests**, **Schemes I asked about**, **Insurance**.
11. **Help:** FAQ (content bundle), Call us, WhatsApp us, Report a problem (serviceRequest `contact`).
12. **Privacy:** My data and privacy (existing), consent purposes, download my data, delete my account.
13. **About:** app version + build number (from `expo-constants`), licences (OSM/ODbL, data.gov.in GODL attribution, MET Norway CC BY 4.0), privacy notice, terms. **Share the app** (Android share sheet with the Play link), **Rate the app** (Coming soon until Play listing).
14. Sign out.

### 5.9 Hindi voice button (new)
A round mic button in the `CurvedHeader` (next to the bell) and on Crop price. The free-form voice **assistant** is a *Coming soon* feature (PRD §4A), so 1.1 builds only **voice navigation**, on device, no paid API:
- Speech-to-text with the phone's own recogniser (`expo-speech-recognition`, `lang: 'hi-IN'` or `en-IN`, on-device where supported). Install with `npx expo install`; it needs a new dev build. No audio is stored or sent to our servers.
- A small intent matcher (`apps/mobile/src/features/voice/intents.ts`, keyword lists in hi and en, unit-tested) maps phrases to screens: "गेहूँ का भाव" → Crop price (wheat), "मौसम" → Weather, "अगला काम / next task" → Crop detail tasks, "बीमा" → Insurance, "मदद" → Help. The answer is read aloud with the existing `expo-speech` logic.
- Anything not matched → "यह जल्द आ रहा है / Coming soon" + the assistant's Notify me switch.
- Microphone permission is asked only on first tap, with a one-line reason.

**Ideas for later (put on More → Coming soon, no build):** farm diary (photos later), expense book per season, buyer connect, group/FPO, soil test booking, community Q&A, refer a farmer.

---

## 6. Pan-India places: state → district → sub-district → village, PIN code and GPS

### 6.1 The source: Local Government Directory (LGD)
LGD (Ministry of Panchayati Raj) is the official master list with stable **LGD codes** for every state, district, sub-district (tehsil/taluk), block, gram panchayat and village, updated continuously. data.gov.in mirrors it (monthly, no API). A maintained open mirror publishes clean Parquet snapshots with a JSON index:

- Index: `https://ramseraph.github.io/opendata/lgd/data/metadata.json` (file names carry a content hash, so **always read the URL from the index**).
- Snapshot dated **2026-12-08** (from the index): `states` 36 rows · `districts` 790 · `subdistricts` 7,112 · `blocks` 7,407 · `tlb_villages` **656,601** (10.2 MB) · `gp_mapping` 694,995 · `pincode_villages` 672,578 · `pincode_urban` 7,307.
- Licence: Government Open Data License – India (attribution: "Source: Local Government Directory, MoPR"). Cross-check one state against `https://lgdirectory.gov.in/downloadDirectory.do` before shipping.
- Village names come in **English and the local script** (Hindi in Hindi-belt states; Bengali, Gujarati etc. elsewhere). For non-Hindi states, Hindi names are not available; show the local-script name + English.

### 6.2 How we ship it (free tiers, no per-search cost)
Do **not** put villages in Firestore (reads cost) or in the content bundle (size). Build static files once with a script and serve them from **Workers KV** through the Worker (KV free: 100k reads/day, 1k writes/day, 1 GB, values ≤ 25 MB).

Script `apps/api/scripts/places-build.mjs` (runs on the founder's PC; Node + `parquet-wasm` or `hyparquet`, dev dependency only):
1. Download the index and the parquet files above into `apps/api/.cache/lgd/` (git-ignored).
2. Write:
   - `places:v1:states` — `[{ lgd, name:{en,hi?}, local?:string }]` (~3 KB).
   - `places:v1:districts` — `[{ lgd, stateLgd, name, agroRegionId?, hasMandi }]` (~60 KB; `agroRegionId` joined from `packages/content/data/districts.json` by `lgdCode` where known).
   - `places:v1:sub:<districtLgd>` — sub-districts + blocks of one district.
   - `places:v1:vil:<districtLgd>` — villages of one district: `[[villageLgd, nameEn, nameLocal, subLgd, pin?], …]` as compact arrays (avg ~830 villages, ~35 KB raw, ~10 KB gzip).
   - `places:v1:pin:<stateLgd>` — `{ "<pin>": [districtLgd, [villageLgd…]] }` per state (36 keys).
   - `places:v1:meta` — `{ version: "lgd-2026-12-08", counts }`.
3. Upload with `wrangler kv bulk put` (~830 keys: under the 1,000 writes/day free limit; the script splits into two days if needed and resumes from a manifest).
4. Re-run quarterly (LGD changes slowly). Keys are versioned; the Worker reads `places:v1:meta.version` for ETags.

### 6.3 API (Worker, `apps/api/src/routes/places.ts`)
| Method & path | Auth | Returns |
|---|---|---|
| `GET /v1/places/states` | none | states (ETag, `cache-control: public, max-age=86400`) |
| `GET /v1/places/districts?state=` | none | districts of a state |
| `GET /v1/places/subdistricts?district=` | none | sub-districts + blocks |
| `GET /v1/places/villages?district=` | none | villages of a district (gzip, ETag) |
| `GET /v1/places/pin/:pin` | none | `{ stateLgd, districtLgd, villages:[…] }` |
| `GET /v1/places/nearest?lat=&lng=` | fb | `{ stateLgd, districtLgd, subLgd?, villages: [{lgd,name,distanceKm}] }` (§6.5) |

All public data; rate-limit by IP (`rl:places:<ip>`, 120/min) using the existing KV counter helper. Responses validated with Zod (schemas in `packages/shared/src/api.ts`, **founder OK needed**).

### 6.4 App: `places/search.tsx` (used by About you, Profile, Mandi, land forms)
- Three ways in, on one screen: **Type** (village/town name), **PIN code** (6 digits → district + its villages), **Use my location** (§6.5).
- Typing without a district first: search runs over the farmer's **state** (download each district's file on demand, max 3 in parallel, cached on disk with `expo-file-system` or AsyncStorage; a state is ~1–3 MB raw). With a district chosen, search only that file (instant).
- Matching on device: normalise (lower-case, strip diacritics/nukta, collapse vowels `aa→a`, `ee→i`, `oo→u`, `w→v`), prefix + contains + Levenshtein ≤ 2 on the English name; exact/prefix on the local-script name; a small Hindi→Latin transliteration table (`apps/mobile/src/features/places/translit.ts`) so "बलिया" also matches "Ballia". Results show village · sub-district · district · PIN.
- Result saves `{ stateId, districtId, subDistrictLgd, villageLgd, villageName }` on the farmer (`villageId` already exists in the model; store the LGD code there).
- Offline: cached files work offline; a message if the district file was never downloaded.

### 6.5 GPS → village ("Use my location")
LGD has no coordinates. Two free options; build **A** in 1.1, keep **B** as a fallback idea:
- **A (no third party at runtime):** add coordinates from **OpenStreetMap** place nodes (`place=village|hamlet|town`, ODbL). The places script reads the India extract (`https://download.geofabrik.de/asia/india-latest.osm.pbf`, ~1.5 GB, run on the founder's PC; or per-state extracts) with `osmium` / `osm-pbf-parser`, matches OSM names to LGD villages within the same district (district from OSM admin boundaries `admin_level=5`), and stores `lat,lng` (rounded to 3 decimals ≈ 100 m) in the village arrays. `GET /v1/places/nearest` loads the district file for the point (district polygon index: `places:v1:distpoly:<stateLgd>`, simplified polygons from OSM `admin_level=5`, ~200 KB/state) and returns the 5 nearest villages. Coordinates never leave our Worker; nothing is logged. Unmatched villages simply have no coordinates.
- **B:** Nominatim reverse geocoding is free but limited to 1 request/second with a named User-Agent and attribution, and sending a farmer's location to a third party needs a consent line. Not recommended.
- Attribution "© OpenStreetMap contributors" goes on About and in the place picker footer.

### 6.6 What changes in existing data
- `packages/content/data/districts.json` keeps agronomy only (agro region, land unit, default language) for districts we have content for, **keyed by `lgdCode`** (the field exists, currently PLACEHOLDER) — **console lane** (C10).
- The About-you screen (F04) switches from `bundle.districts` to `/v1/places/*`. A district without agronomy content falls back to its **state's default agro region** (new map `stateDefaultRegion` in content, C10) so recommendations still run.
- Firestore stays `farmers.stateId` / `districtId` (now LGD codes as strings) / `villageId` (LGD village code) / `villageName`. **Migration:** existing farmers keep old ids; a one-off admin route maps `up-ballia` → LGD `"<code>"` using the content `lgdCode`. Rules unchanged (fields already exist).

---

## 7. data.gov.in and other datasets

### 7.1 How to call data.gov.in (already done for mandi in `packages/server/src/mandi.ts`)
`GET https://api.data.gov.in/resource/<resource-id>?api-key=$DATA_GOV_IN_API_KEY&format=json&limit=<n>&offset=<n>&filters[<field>]=<value>&sort[<field>]=desc`
- Key **only** in `apps/api/.dev.vars` and `wrangler secret put DATA_GOV_IN_API_KEY` (already set). Never in the app, never logged (scrub `api-key=` in Sentry and error messages — add a test).
- Responses: `{ status: 'ok', total, count, records: [...] }`. Field names differ between datasets (`modal_price` vs `Modal_Price`); parse defensively (existing `parseAgmarknet` pattern) and validate with Zod.
- Before using a new resource, **verify it** with `apps/api/scripts/datagov-probe.mjs <resource-id>` (new, step D0): prints `total`, field names and 3 sample records. Record results in `apps/api/README.md`. Resource ids below were read from the data.gov.in pages on 13 Dec 2026.

### 7.2 Datasets to use

| # | Dataset (publisher) | Resource id / source | Fields | Use | How we store it |
|---|---|---|---|---|---|
| 1 | **Current daily price of commodities from mandis** (Agmarknet, DMI) | `9ef84268-d588-465a-a308-a864a43d0070` (in code) | state, district, market, commodity, variety, grade, arrival_date, min/max/modal_price | Today's prices, pan-India | D1 `mandi_prices` (daily, 120-day window) |
| 2 | **Variety-wise daily market prices** (Agmarknet) | `35985678-0d79-46b4-9ed6-6f13308a1d24` (in code) | State, District, Market, Commodity, Variety, Grade, Arrival_Date, Min/Max/Modal_Price | 3–10 years of history for forecasts | Monthly medians in D1 `mandi_monthly` (backfill script, §8.3) |
| 3 | **District-wise, season-wise crop production statistics (from 1997)** (DA&FW) | `35be999b-0208-4354-b557-f6ca9a5355de` | State_Name, District_Name, Crop_Year, Season, Crop, Area, Production (verify with probe) | District yield factor (district vs state yield) for projections | Small JSON in KV `stats:yield:v1` (district×crop 5-year avg) |
| 4 | **Daily district-wise rainfall** (IMD grid / NRSC VIC, via DoWR) | `6c05cd1b-ed59-40c2-bc31-e314f39c6971` | State, District, Date, Year, Month, rainfall (mm), agency | Rain vs normal for suggestions; past-season context | KV `stats:rain:<stateLgd>:<yyyy-mm>` monthly totals; normals from 2018–2025 |
| 5 | **Daily soil moisture** (NRSC) | `4554a3c8-74e3-4f93-8727-8fd92161e345` | State, District, Date, Year, Month, value | "Soil is dry, irrigate" suggestion (district level, optional) | KV latest per district, refreshed weekly |
| 6 | **MSP** (CACP/PIB) | data.gov.in sets are old (to 2012-13; 2018-22) → **content data** entered by the founder each season from the PIB/CACP release | crop, year, season, ₹/qtl | MSP floor line, break-even vs MSP | `packages/content/data/msp.json` (C10) |
| 7 | **Cost of cultivation** (DES, CACP cost studies, A2+FL and C2 per hectare by state) | `desagri.gov.in` cost-of-cultivation archive (Excel/PDF); data.gov.in only has old single-year sets | crop, state, cost per ha by item | Default investment per acre by state | Content `costs.json` per crop × state, `PLACEHOLDER` until the founder enters it (C10) |
| 8 | **LGD** (MoPR) | §6.1 | codes and names | Place search | KV (§6.2) |
| 9 | **LGD villages with PIN codes** | §6.1 `pincode_villages` | village LGD → PIN | PIN search | KV per state |
| 10 | **OpenStreetMap** (ODbL) | Geofabrik India extract | place nodes, admin boundaries | GPS → village, mandi coordinates (where tagged) | Joined into KV files |
| 11 | MET Norway (CC BY 4.0) | in code | forecast | Weather, sky state | as today |

Also worth knowing, **not** used in 1.1: UPAg (`upag.gov.in`, unified agri statistics, no open API yet), eNAM (trade data, no open API), Soil Health Card portal (`soilhealth.dac.gov.in`, no bulk open API; we keep our district → soil guess table), IMD district forecasts (no open API; MET Norway stays), Bhuvan (needs registration). Revisit when they open APIs.

### 7.3 Commodity names
Agmarknet has ~350 commodity names. Ship a full mapping file `packages/content/data/commodities.json` (C10): `{ agmarknet: "Bengal Gram(Gram)(Whole)", id: "chana", name: {hi, en}, unit: "qtl", storable: true, perishableDays?: 5, illustration: "chana" }`. `CROP_COMMODITIES` in `packages/server/src/mandi.ts` then reads from it. Unknown commodities still display with their Agmarknet English name and a generic illustration.

### 7.4 Name matching (Agmarknet district names → LGD)
Agmarknet uses its own spellings ("Kanpur(Dehat)", "Sant Kabir Nagar", old district names). Build `apps/api/scripts/mandi-district-map.mjs`: pull distinct `(state, district)` pairs from 30 days of dataset 1, fuzzy-match to LGD districts in the same state (normalise, Jaro-Winkler ≥ 0.9), write `apps/api/data/agmark-district-map.json` + a `overrides` section for manual fixes; print unmatched pairs. Commit the JSON (public names only). Same for markets → district when the district field is blank.

---

## 8. Pan-India mandi prices

### 8.1 Daily import (replace launch-district filtering)
- Fetch dataset 1 **by state** (36 states), paginated (`limit` 1000 — verify the max with the probe; fall back to 500).
- Workers Free: 50 subrequests and ~10 ms CPU per invocation. So the import becomes **resumable**: cursor `mandi:cursor:<date>` in KV (`{ stateIdx, offset }`). The 18:30 cron starts it; the existing `*/10` cron (`alertSender`) also calls `continueMandiImport()` when the cursor exists and is not done (≤ 40 subrequests per tick). No new cron triggers (5 are used).
- Rows → D1 `mandi_prices` via `INSERT OR REPLACE` in batches of 50 (existing `save`), plus `district_lgd` from the map (§7.4).
- Expected volume: ~5–20k rows/day → under D1's 100k rows written/day; keep 120 days of daily rows (the daily job deletes older rows in chunks).
- Monthly roll-up: after the import finishes, upsert `mandi_monthly` for the (district, market, commodity, month) keys touched today (median of daily modals so far this month). Median in JS, not SQL.

### 8.2 D1 changes (`apps/api/migrations/0002_mandi_panindia.sql`)
```sql
ALTER TABLE mandi_prices ADD COLUMN state_lgd TEXT;
ALTER TABLE mandi_prices ADD COLUMN district_lgd TEXT;
CREATE INDEX IF NOT EXISTS mandi_prices_dlgd ON mandi_prices (district_lgd, commodity, date);

CREATE TABLE IF NOT EXISTS mandi_monthly (
  district_lgd TEXT NOT NULL,
  market TEXT NOT NULL,            -- '' = district-level median across markets
  commodity TEXT NOT NULL,
  month TEXT NOT NULL,             -- YYYY-MM
  median INTEGER NOT NULL,         -- ₹/qtl modal median
  p10 INTEGER, p90 INTEGER,
  days INTEGER NOT NULL,
  PRIMARY KEY (district_lgd, market, commodity, month)
);
CREATE INDEX IF NOT EXISTS mandi_monthly_c ON mandi_monthly (commodity, month);

CREATE TABLE IF NOT EXISTS mandi_markets (
  market TEXT PRIMARY KEY,
  district_lgd TEXT NOT NULL,
  state_lgd TEXT NOT NULL,
  last_seen TEXT NOT NULL,         -- YYYY-MM-DD
  lat REAL, lng REAL               -- from OSM where tagged; may be null
);
```
`mandi_map` stays for backward compatibility until A12's queries move to `district_lgd`.

### 8.3 History backfill (one-off, founder's PC)
`apps/api/scripts/mandi-backfill.mjs`: for each state × commodity in `commodities.json`, page dataset 2 sorted by `Arrival_Date` desc back to **2016-01** (10 years), aggregate to monthly medians per (district, market) and per district (`market=''`), write `apps/api/.cache/mandi_monthly_part_N.sql` with ≤ 90,000 rows per file, then `wrangler d1 execute anvaddya --remote --file=…` **one file per day** (D1 free = 100k rows written/day). Resumable via a local manifest. Rough size: ~700 districts × ~40 traded commodities × ~3 markets × 120 months ≈ a few million rows at most → realistically 1–2 M after sparsity; keep only commodities in `commodities.json` with `forecast: true` (start with the 20 Phase 1 crops + top 30 vegetables/fruits) to stay near ~500k rows (≈ 6 days of loading). Respect data.gov.in: 1 request/second, retry with backoff.

### 8.4 API
| Method & path | Auth | Purpose |
|---|---|---|
| `GET /v1/mandi/markets?district=<lgd>` | fb | Markets with `last_seen` in 30 days |
| `GET /v1/mandi?district=<lgd>&market=` | fb | Latest prices (existing route, extended to LGD + market filter) |
| `GET /v1/mandi/trend?market=&commodity=` | fb | Existing |
| `GET /v1/mandi/forecast?district=&commodity=&market=` | fb | §9 output; KV-cached 24 h (`fc:v1:<district>:<market>:<commodity>`) |
| `GET /v1/mandi/compare?district=&commodity=` | fb | Today's price at every market of the district + top 3 in the state |

---

## 9. Price forecast ("when will prices rise")

### 9.1 Method v1 (`seasonal-naive-trend`, placeholder statistics)
Pure functions in **`packages/shared/src/forecast.ts`** (**founder OK needed**; unit-tested). Input: monthly medians for (district or market, commodity), up to 120 months.
1. **Clean:** drop months with `days < 3`; winsorise each month to [P5, P95] of the series.
2. **Seasonal index** `S[m]` for calendar month m: for each year with ≥ 8 months of data, `median(month)/median(year)`; `S[m]` = median over years; normalise so mean(S) = 1. Needs ≥ 2 years, else S = 1.
3. **Level** `L` = mean of the last 3 months deseasonalised (`price / S[m]`).
4. **Trend** `T` = slope of a Theil–Sen line through the last 12 deseasonalised months, **damped** (φ = 0.8 per month) and capped at ±3%/month.
5. **Forecast** for h = 1…6: `mid[h] = (L + T·Σφ^i) · S[m+h]`.
6. **Band:** empirical residuals of this method on its own history (rolling origin, h-step) → P10/P90 multipliers per horizon; if < 24 residuals, use ±12% · √h.
7. **"When will prices rise":** `bestMonth` = argmax mid[h]; `upChance[h]` = share of past years where price in month m+h > price in the current month (needs ≥ 3 years, else omitted).
8. **Fallback chain:** market → district (`market=''`) → state median of districts → "not enough data" (no number shown).
9. **Guardrails:** never show a forecast for perishables beyond `perishableDays`-aware advice (tomato, onion: show the band but the suggestion engine never says "hold" for > 2 weeks); always the "not a promise" line; show data years used ("based on 7 years").

### 9.1A Short-range view (90 days + 30-day estimate)
A second forecaster `short-trend@1` for daily data: input the last 90 daily modal prices (market, else district median per day); output 30 daily points. Method: 7-day moving average as level, Theil–Sen slope over the last 30 days damped toward 0 (φ = 0.95/day), band = standard deviation of daily residuals over 90 days × √h, clipped to [P5, P95] of the last year. Same `PriceForecast` shape with `granularity: 'day'` (add `granularity: z.enum(['day','month'])` to the schema and rename `points[].month` to `points[].period`). Labelled **"Estimate"** in the UI. Daily input from D1 `mandi_prices` (120 days kept). ML can replace it through the same interface.

### 9.2 The interface (so ML can replace it later)
```ts
// packages/shared/src/forecast.ts
export const priceForecast = z.object({
  method: z.string(),              // 'seasonal-naive-trend@1' | 'ml-lgbm@1' ...
  basis: z.enum(['market', 'district', 'state']),
  commodity: z.string(),
  districtLgd: z.string(),
  market: z.string().optional(),
  asOf: localDate,                 // last data month end
  lastPrice: rupees,
  points: z.array(z.object({ month: z.string(), mid: rupees, p10: rupees, p90: rupees })).max(12),
  bestMonth: z.string().nullable(),
  upChance: z.record(z.string(), z.number().min(0).max(1)).optional(),
  yearsUsed: z.number().int(),
});
export interface PriceForecaster {
  id: string;
  forecast(series: MonthlyPoint[], ctx: { commodity: string; asOfMonth: string; horizon: number }): PriceForecast | null;
}
```
- The Worker picks the forecaster by `FORECASTER=seasonal-naive-trend@1` (wrangler var).
- **ML later (no paid service):** train offline (Python/LightGBM or similar on the founder's PC or free Colab/Kaggle) on `mandi_monthly` + rainfall + arrivals, run a monthly batch that writes `PriceForecast` JSON into KV `fc:ml1:<district>:<commodity>`; the Worker's `ml` forecaster just reads KV. Same schema, same screens. Log `method` in every response. Keep a backtest script (`apps/api/scripts/forecast-backtest.mjs`) that reports MAPE by horizon for each method so the founder can compare before switching.

### 9.3 Tests
Fixtures: a flat series, a pure seasonal series (index recovered within 2%), a trending series (damped), a short series (fallback), a gappy series, a spike (winsorised). Snapshot of `bestMonth` for wheat-like (peak before harvest) and tomato-like (volatile) series.

---

## 10. Crop projection: growth, investment, output and return

Pure function **`packages/shared/src/projection.ts`** (**founder OK needed**), called by the Worker (`GET /v1/plans/:planId/projection`, fb, owner or staff) and cached on device 12 h.

**Inputs:** plan (`cropId`, `variantId`, `sowDate`, `areaAcres`), variant (`durationDays`, `stages`, `costPerAcreRs`, `typicalYieldQtlPerAcre` — content PLACEHOLDERs), optional state cost table (`costs.json`), district yield factor (dataset 3), price forecast for the harvest window (§9), MSP (content), farmer's own costs if entered (U9).

**Outputs (`cropProjection` Zod schema):**
- **Growth:** stage dates (sow + offsets), `harvestFrom/harvestTo` (± 7 days), today's stage and % progress.
- **Investment:** `costRs` = Σ items (seed, fertiliser, plant protection, labour, irrigation, machinery, other) × area. Source tag per item: `farmer` | `state_avg` | `content_default`.
- **Output:** `yieldQtl` = typical yield × district factor (clamped 0.6–1.4) × area, as low/mid/high (×0.8 / ×1 / ×1.15 — PLACEHOLDER constants in content `thresholds.json`).
- **Price at harvest:** forecast P10/mid/P90 for the harvest month at the farmer's district; if missing, last 3-year same-month median; if the crop has MSP and price < MSP, show both.
- **Income** low/mid/high = yield × price (low×low, mid×mid, high×high), **profit** = income − cost, **break-even price** = cost / mid yield, **return on investment** % = profit_mid / cost.
- **Best time to sell** (storable crops only): month within harvest + `maxStorageMonths` (content per commodity, default 0 for perishables) with the highest mid price, and the extra ₹ vs selling at harvest minus a storage cost placeholder (₹/qtl/month in thresholds).
- `confidence`: `low` | `medium` | `high` from data years + whether costs are the farmer's own.

**Display rules:** ranges, never one number; Indian grouping (`₹1,25,000`); "not a promise"; every PLACEHOLDER-derived value shows a small "estimate" chip until the founder verifies content.

**Recommendation screens (F15/F16)** use the same function for their investment/return columns so numbers match across the app.

---

## 10A. Crop health score

Pure function `cropHealth()` in `packages/shared/src/projection.ts`, run in homeBuilder and stored in `home.crops[].health = { score: 0–100, band: 'good'|'watch'|'act', reasons: ReasonKey[] (≤3) }`. No new Firestore reads.

Score = 100 minus penalties (weights in content `thresholds.json`, PLACEHOLDER):
- **Care on time:** −8 per care task overdue > 2 days (`computeTasks` vs `logs` completions), max −40.
- **Weather risk:** −15 for an approved risk event in the next 10 days for this cell, −25 if severity 3.
- **Stage timing:** −10 if the plan is > 20% past `durationDays` without a harvest log.
- **Water:** −10 if the `irrigate` rule (§11) fires for this plan.
- **Price outlook (small):** −5 if the harvest-month forecast mid is below the break-even price.

Bands: ≥ 75 good, 50–74 watch, < 50 act. It is **not** a disease diagnosis (Crop Doctor is Coming soon); the card says "कामकाज और मौसम के आधार पर / Based on tasks and weather". Unit tests for each penalty and clamping.

**Harvest-earnings estimate on the card:** homeBuilder also writes `home.crops[].earnings = { lowRs, highRs, confidence }` from `projection()` (§10), reading forecasts from KV (at most one KV read per distinct district × commodity per run).

## 11. Suggestions engine

Pure function **`packages/shared/src/suggest.ts`** (**founder OK needed**), run by the Worker's **homeBuilder** (06:00 IST) so the Home screen still costs **1 read**. Output stored in `home.suggestions` (max 6; Home shows the top 3).

```ts
export const suggestion = z.object({
  id: z.string(),                       // stable: `${kind}:${planId ?? ''}:${key}`
  kind: z.enum(['sell_now', 'hold', 'price_rising', 'task_due', 'weather_prep', 'irrigate',
                'next_crop', 'scheme', 'insurance_deadline', 'complete_profile', 'add_crop']),
  priority: z.number().int().min(1).max(100),
  planId: id.optional(),
  titleKey: z.string(), bodyKey: z.string(),          // i18n keys (apps/api/src/i18n/suggest.ts, en+hi)
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  action: z.object({ route: z.string(), label: z.string() }).optional(),
  expiresOn: localDate,
});
```

**Rules v1** (thresholds in content `thresholds.json`, PLACEHOLDER):
| Kind | When | Example (en) |
|---|---|---|
| `price_rising` | a crop the farmer grows (or harvests within 60 days) has `mid[bestMonth] ≥ lastPrice × 1.08` and `upChance ≥ 0.6` | "Wheat prices in Ballia usually rise by March (+9%)." |
| `hold` | storable crop harvested (log) and bestMonth within `maxStorageMonths`, gain > storage cost | "Store your mustard till April if you can: likely ₹350/qtl more." |
| `sell_now` | perishable or forecast falling > 5% next month, or today ≥ P90 of the band | "Tomato is high today at Rasra mandi. Good day to sell." |
| `task_due` | a care task due today/tomorrow (from `computeTasks`) | "Spray for aphids on mustard tomorrow." |
| `weather_prep` | approved risk event in 10 days (existing) | "Heavy rain Thu–Fri: clear field drains." |
| `irrigate` | soil moisture (dataset 5) below district P20 and no rain > 5 mm in 3 days, crop in a water-sensitive stage | "Soil is dry in your area. Irrigate wheat this week." |
| `next_crop` | a plan ends within 30 days → top 2 from the recommendation engine with expected return (§10) | "After paddy, mustard or chana fit your field." |
| `scheme` / `insurance_deadline` | content scheme matches the farmer's state + crop, deadline in 21 days | "PMFBY rabi enrolment closes 31 Dec." |
| `complete_profile`, `add_crop` | missing data | "Add your village to get local prices." |

Ranking: priority = base(kind) + urgency (days to deadline) + money at stake (₹ difference, log-scaled). De-duplicate per plan; at most 1 price suggestion per crop. Never show a price suggestion when `yearsUsed < 3`. Every suggestion has a speaker read-out.

---

## 12. Data model, API, rules, read/write costs

### 12.1 `packages/shared` changes (**founder OK needed**, one commit, merged first)
- `models/ops.ts` `homeDoc`:
  - `crops[]` += `health?: { score, band, reasons }` (§10A), `earnings?: { lowRs, highRs, confidence }` (§10A).
  - `crops[]` += `plotName`, `areaAcres`, `variantId`, `sowDate`, `nextTasks?: { kind: 'spray'|'fertiliser'|'irrigation'|'weeding'|'other'; dueOn: localDate }[]` (≤ 3, precomputed so the card needs no bundle lookup on cold start; the app still recomputes when the bundle is present).
  - `weather.now?: { tempC, windKph, humidityPct, rainChancePct, sky: 'sunny'|'cloudy'|'rain'|'storm' }`.
  - `suggestions?: Suggestion[]` (≤ 6).
  - `priceNudge` → keep, filled from the forecast.
  - Size check: home doc must stay < 40 KB.
- `SERVICE_REQUEST_TYPES` += `land_sell`, `land_buy`, `land_lease_in`, `land_lease_out`; `serviceRequest` += optional `land?: { areaAcres?, areaLocal?, localUnit?, priceRs?, priceUnit?: 'total'|'per_acre'|'per_acre_year', villageIds?: string[] (≤3), purpose?, byDate?, waterSource?, roadAccess?, docsReady? }`.
- `models/farmer.ts`: optional `subDistrictLgd`, `kisanId`, `kccHolder`, `pmKisan`, `upiId` (regex `^[\w.\-]{2,256}@[a-zA-Z]{2,64}$`), plot `landRecordNo`.
- New: `forecast.ts`, `projection.ts`, `suggest.ts`, `places.ts` (schemas + normalise/match helpers), `api.ts` request/response schemas for every new route.
- Privacy: new personal fields (`kisanId`, `upiId`, `landRecordNo`, land request details) → PRD §10 table, export (`/privacy/export`) and erasure code, consent purpose = core account purpose (D7).

### 12.2 Firestore rules (`firebase/firestore.rules`) + tests
- `farmers/{fid}`: allow the new optional fields with type/length checks; farmer can write own.
- `serviceRequests`: allow the four land types and validate `land` (sizes, enums, `villageIds` ≤ 3).
- No new collections. No new listeners.

### 12.3 Read/write costs (state in each PR)
| Screen | Reads | Writes |
|---|---|---|
| Home | 1 (home doc listener, as today) | 0 |
| Crop detail | 0–2 cache-first (plan, plot) | task done = 1 |
| Projection, Mandi, Crop price, Places | 0 (Worker + KV/D1) | 0 |
| Profile | 2 (as today) + cached plots/plans | edit = 1 |
| Land request | 0 | 1 (+ email via Worker) |
| homeBuilder per farmer | + 0 extra Firestore reads (projection/suggestions use KV/D1 and data already read) | 1 (as today) |

---

## 13. Free-tier budget check

| Service | Free limit | 1.1 use (≈1,000 farmers) |
|---|---|---|
| Workers | 100k req/day, 10 ms CPU, 50 subrequests | Places ~3k/day, mandi ~5k/day, import ticks ~30/day ✔ |
| KV | 100k reads/day, 1k writes/day, 1 GB | Places files ~900 keys (one-off, over 1–2 days), forecasts cache ~500 writes/day max — **cap forecast cache writes at 600/day** (count in KV, skip caching when over) ✔ |
| D1 | 5 M rows read/day, 100k rows written/day, 5 GB | Daily import ≤ 20k writes, roll-up ≤ 10k, backfill ≤ 90k/day only while loading (pause the daily roll-up on backfill days or split) ✔ |
| Firestore Spark | 50k reads, 20k writes/day | unchanged per farmer ✔ |
| Cron | 5 triggers | unchanged (continuation rides on `*/10`) ✔ |

If any limit approaches, the Worker logs a `limit_near` job_run note and the console analytics shows it (existing watchlist, TRD §16).

---

## 14. Decisions for the founder to confirm (add to `docs/decisions.md`)

| # | Decision | Recommendation |
|---|---|---|
| D1 | Design 1.1: pastel green + white, blue accents, illustrated + animated, no photos (tokens §3.2) | Yes (already chosen 13 Dec) |
| D2 | Bottom bar Home · Mandi · centre camera (Crop Doctor Coming soon) · Seva · More; hamburger for profile | Yes |
| D3 | Places from LGD (codes as ids) served from KV; GPS via OSM-matched coordinates, no runtime third party | Yes |
| D4 | Mandi pan-India, daily rows kept 120 days, monthly medians kept 10 years | Yes |
| D5 | Forecast v1 = seasonal-naive-trend, shown as a band with "not a promise"; ML later behind `PriceForecaster` | Yes |
| D6 | Land sell / buy / lease = service request forms only, no public listings in 1.1 | Yes |
| D7 | Optional profile fields Kisan ID, KCC, PM-KISAN, UPI ID, land record no. under the core purpose; **no bank account numbers** | Yes |
| D8 | MSP and cost-of-cultivation values are content entered by the founder (data.gov.in copies are outdated) | Yes |
| D9 | The app agent may edit `packages/tokens` for step U2 if Antigravity is busy | Founder's call |

---

## 15. Ordered build steps with acceptance criteria

Prefixes: **U** = UX (app lane), **D** = data/API (app lane), **C** = console lane. Steps marked ⚑ touch `packages/shared` or root config (**founder OK needed**). Run order for the **app** track: U1, D0, ⚑S3, U2, U3, U4, D1, D2, U5, D3, D4, U6, D5, D6, U7, U8, U9, U10, U11, D7. Every U step ends with emulator screenshots shown to the founder before merging (§1 working rule). Console track: C9, C10, C11 in parallel (U2 needs C9 merged or mocks tokens locally).

### Founder-unblocked quick fix

**[ ] U1 Remove developer options from release builds**
- Delete the `today-more → /dev/home` link; the dev routes (`app/dev/*`) are reachable only when `__DEV__` or `EXPO_PUBLIC_DEV_TOOLS=1`; a guard in `app/dev/_layout.tsx` redirects to `/` otherwise. Release build sets neither.
- Remove any Firestore/emulator wording from user-facing strings.
- AC: in a release APK there is no entry or deep link that opens a dev screen (`adb shell am start -d anvaddya://dev/home` lands on Home); dev build still opens the kitchen sink; jest test for the guard; typecheck/lint/test pass.

### Data foundations

**[ ] D0 data.gov.in probe + dataset notes**
- `apps/api/scripts/datagov-probe.mjs <resource-id> [filters]` reads the key from `.dev.vars`, prints total, fields, 3 records; never prints the key. Run it for datasets 1–5 (§7.2) and record fields/limits (max `limit`, rate) in `apps/api/README.md`.
- AC: README table filled for 5 datasets; a unit test proves the key is redacted from thrown errors and Sentry payloads.

**[ ] ⚑ S3 Shared models 1.1** (founder OK)
- Everything in §12.1 (schemas only + pure helpers' types), `api.ts` contracts for §6.3, §8.4, §10, §11.
- AC: unit tests for the new schemas (valid + invalid fixtures), UPI regex, land request validation; existing tests pass; merged to `main` before U3/D2.

### Design system

**[ ] C9 Pastel tokens (console lane)**
- Replace the palette and semantic tokens per §3.2 in `packages/tokens` (colors, radius, shadow), update the Tailwind preset and `console.css`; console screens keep working with the new semantic names.
- AC: token tests updated; contrast test (every text/background pair in the semantic map ≥ 4.5:1); console builds.

**[ ] U2 App design system 1.1**
- Restyle existing components; add the components in §3.3; `SkyScene` with five states and reduce-motion; plant art recoloured; kitchen sink shows all of them in hi/en.
- AC: kitchen sink renders in hi and en with no hard-coded colours (lint rule `no-restricted-syntax` for hex literals in `apps/mobile/src`); tap targets ≥ 56 dp (existing test helper); reduce motion freezes animations (test); 60 fps on the emulator profile for the sky + plant (manual check noted in status).

### Navigation and Home

**[ ] U3 Tabs, bottom bar, hamburger, bell**
- Routes per §4, `/today` redirects to `/(tabs)`; centre button → `/soon/crop_doctor`; bell shows the unread badge (existing listener); `menu.tsx` modal.
- AC: every old route still opens (deep-link test list); back button behaviour: Android back on a tab goes to Home, then exits; icon + word on every tab; screen reader labels on hamburger, bell, centre button.

**[ ] D1 Home doc 1.1 (homeBuilder)**
- Fill `crops[].plotName/areaAcres/variantId/sowDate/nextTasks`, `weather.now` (from the cell's current hour), keep size < 40 KB.
- AC: unit tests for the builder with 0, 1 and 5 plans; emulator test: a rebuilt home doc validates against the new schema; Today still 1 read.

**[ ] U4 Home crop carousel**
- §5.1 in full: header, pager with `01 / 05`, sky + plant + chips, % grown, days since sowing / to harvest, health score and earnings (hidden until D6 fills them), countdowns, explore, empty states, risk banner, mandi nudge, quick tiles.
- AC: with the emulator test farmer (wheat + mustard) the carousel shows 2 cards with correct day/stage and countdowns matching `computeTasks`; swiping works with TalkBack (accessibility actions "next crop"); 1 Firestore read on open (Firestore debug log); offline shows the cached doc with the offline banner.

**[ ] U5 Crop detail redesign**
- §5.2 (projection card uses mock data until D5).
- AC: plot outline renders from cached plot; stage timeline dates = sowDate + stage offsets (unit test); task Done writes one log (existing); speaker reads the summary in hi and en.

### Places

**[ ] D2 Places build script + KV + routes**
- §6.2–6.3 (without GPS). Script, KV upload (resumable), routes with ETag, rate limit, Zod.
- AC: `places-build.mjs --dry-run` prints counts equal to the index (36 / 790 / ~7.1k / ~656k); route tests with a 2-district fixture; KV writes ≤ 1,000 per run (script refuses more); `GET /v1/places/pin/277001` style lookup returns its district (fixture).

**[ ] D3 GPS → village (OSM)**
- §6.5 A: OSM matching in the build script, district polygons, `/v1/places/nearest`.
- AC: match rate printed per state (target ≥ 60% of villages with coordinates in launch states); nearest returns the right district for 5 fixture points; coordinates rounded and never logged (test on the Sentry scrubber).

**[ ] U6 Place search screen + About-you/Profile switch**
- §6.4: type / PIN / location; on-device matching + transliteration; saves LGD ids; About you and Profile use it; Mandi uses it for district choice.
- AC: unit tests for normalise/match ("baliya", "बलिया", "Ballia" all find Ballia; Levenshtein ≤ 2); typing shows results < 150 ms for a 3,000-village district on the emulator; works offline after first load; existing farmers' old district ids still display (migration fallback).

### Mandi and forecast

**[ ] D4 Mandi pan-India import + roll-up + backfill script**
- §7.4 district map, §8.1–8.3: migration 0002, resumable import over all states, continuation on `*/10`, 120-day pruning, `mandi_monthly` roll-up, backfill script.
- AC: import test with a mocked API over 3 states × 3 pages resumes across 2 invocations with ≤ 40 subrequests each; D1 contains `district_lgd` for ≥ 95% of rows (unmatched logged); pruning deletes > 120-day rows; backfill script writes files ≤ 90k rows and resumes from its manifest.

**[ ] D5 Forecast + projection + API**
- `forecast.ts` (§9, both forecasters incl. §9.1A), `projection.ts` (§10), routes `/v1/mandi/forecast`, `/v1/mandi/compare`, `/v1/plans/:id/projection`, KV cache with the daily write cap.
- AC: tests in §9.3; projection tests for a storable and a perishable crop, with and without farmer costs, with MSP floor; `forecast-backtest.mjs` prints MAPE by horizon on a fixture; responses validate against `api.ts`.

**[ ] U7 Mandi pan-India + Crop price screen**
- §5.4 and §5.5.
- Includes the 90-day / 1-year toggle (§9.1A) and Share to WhatsApp.
- AC: choosing any state/district with mandis lists markets and prices; forecast chart shows history + band + best month, with "not a promise" and source; 90-day view shows the 30-day "Estimate"; no forecast shown when `yearsUsed < 3`; share text contains prices only (unit test on the text builder); 0 Firestore reads; emulator screenshots in hi and en.

### Projection, suggestions, Seva, Profile

**[ ] D6 Suggestions in homeBuilder**
- `suggest.ts` rules §11, i18n in `apps/api/src/i18n/suggest.ts` (en + hi), into `home.suggestions`.
- Also `cropHealth()` (§10A) and `earnings` into `home.crops[]`.
- AC: unit tests per rule (fires / does not fire), ranking and de-duplication; health-score penalty tests; no price suggestion when data < 3 years; home doc size test.

**[ ] U8 Projection screen + suggestions UI**
- §5.3 and the suggestion strip/cards on Home and Crop detail.
- AC: numbers on Projection equal the API (snapshot); ranges and "estimate" chips shown for PLACEHOLDER-based values; suggestion action links open the right screens.

**[ ] U9 Seva grid + land requests + My actual costs**
- §5.6, §5.7; "My actual costs" on Projection writes `cropPlans/{id}.costs?: Record<costItem, rupees>` (add to S3 schema, rules, export/erasure).
- AC: four land types create valid `serviceRequests` (rules tests), email arrives (local Resend test like B11), rate limit 5/day holds; costs edit = 1 write and changes the projection.

**[ ] U10 Profile 1.1**
- §5.8 sections; local-only settings in AsyncStorage; new optional fields with consent text; export/erasure updated; About licences.
- AC: every row opens; new fields save (1 write) and appear in "Download my data"; erasure test removes them; rules tests for invalid UPI/kisanId; text-size setting scales AppText.

**[ ] U11 Hindi voice button**
- §5.9: mic in header and Crop price, on-device recognition, intent matcher, read-out, Coming soon fallback.
- AC: intent tests (≥ 15 phrases hi + en map to the right routes); permission asked only on first tap; works with no network for matching (recogniser availability noted); no audio leaves the phone; emulator screenshots.

**[ ] D7 Rain and soil-moisture context (optional, after U10)**
- Weekly fetch of datasets 4 and 5 for districts with active farmers (resumable on `*/10`), KV storage, `irrigate` rule and a "rain vs normal" line on Crop detail.
- AC: fetch stays ≤ 40 subrequests per tick; rule tests; feature flag `RAIN_CONTEXT=true`.

### Console lane

**[ ] C10 Content 1.1 (console lane)**
- `commodities.json` (§7.3, with `forecast`, `storable`, `maxStorageMonths`, `perishableDays`), `msp.json`, `costs.json` (state × crop × item, PLACEHOLDER), `stateDefaultRegion`, LGD codes in `districts.json`, new thresholds (yield bands, storage cost, suggestion thresholds), FAQ strings; Zod schemas for these live in `packages/shared` (app agent adds them in S3).
- AC: bundle validates; every agronomic or money value marked PLACEHOLDER; console content pages list the new files.

**[ ] C11 Console: land requests + data health**
- Requests list filters the four land types and shows `land` details; a "Data health" card: last mandi import, rows, unmatched districts, places version, forecast cache writes today.
- AC: works against the emulator with seed data; reads ≤ 50 per page view.

---

## 16. Founder to-dos

- [ ] Approve this file, copy it to `docs/`, add the steps to `coordination/STEPS.md`, log §14 decisions.
- [ ] Say OK for ⚑ S3 (shared models) and decide D9 (who edits tokens).
- [ ] Keep `DATA_GOV_IN_API_KEY` only in `.dev.vars` and Wrangler secrets (already done). If the key was ever pasted in a chat, regenerate it on data.gov.in.
- [ ] Run the one-off scripts on your PC when the agent asks: `places-build` (≈ 15 min + 1–2 days of KV upload), OSM extract (≈ 1.5 GB download), `mandi-backfill` (several hours, then one `wrangler d1 execute` per day for about a week).
- [ ] Enter MSP 2026-27 values and cost-of-cultivation defaults (or approve the agent's draft from the CACP reports) in the console.
- [ ] Send the reference images for the 8 screens so the agent can match them.

---

## 18. Fast path (founder decision, 13 Dec 2026, overrides §6, §8 and §15 where they differ)

Goal: the 1.1 app ready as soon as possible, with no multi-day data loading.

1. **Who runs the scripts:** the app agent runs every one-off script on the founder's PC. The founder only keeps it on and online.
2. **Places in one go:** KV holds **one key per state**, `places:v1:state:<stateLgd>` (its districts, sub-districts, villages with PIN codes; compact arrays, ≤ 25 MB per value), plus `places:v1:states` and `places:v1:meta`. That is about 40 KV writes, so the upload finishes in one run. The routes in §6.3 stay the same; the Worker slices the state file and caches it in memory per isolate.
3. **GPS → village is postponed:** D3 moves to the end of the list. Until then, "Use my location" picks the **district** (from the farmer's plot or a small district-centre table) and the farmer taps the village from that district's list. No OpenStreetMap download in 1.1.
4. **Mandi history in about a day:** keep **5 years** (from 2021-12), not 10. Store one row per (district, market, commodity) with all its months as JSON (`mandi_series`), instead of one row per month. Backfill the Phase 1 crops for all states first (well under 100k rows, one day); other commodities fill in automatically, a few states per night, on the existing cron. `mandi_monthly` in §8.2 becomes:
   ```sql
   CREATE TABLE IF NOT EXISTS mandi_series (
     district_lgd TEXT NOT NULL,
     market TEXT NOT NULL,          -- '' = district median across markets
     commodity TEXT NOT NULL,
     months TEXT NOT NULL,          -- JSON [[ 'YYYY-MM', median, p10, p90, days ], ...]
     updated TEXT NOT NULL,         -- YYYY-MM-DD
     PRIMARY KEY (district_lgd, market, commodity)
   );
   ```
   The forecast reads one row. Forecasts still need ≥ 3 years (§9.1 guardrails unchanged).
5. **Screens first:** UI steps are built against small sample data (fixtures) so the founder sees the new app early; the real all-India data is switched in when D2 and D4 land.

New app-track order: **U1, D0, S3, U2, U3, D1, U4, U5, U6\*, D2, D4, D5, U7, D6, U8, U9, U10, U11, D7, D3** (\* U6 first runs on sample places data and switches to D2's routes when D2 merges).

---

## 17. Image-generation prompts (reference only; not for the agent to build)

Style block (use in every prompt):
```
High-fidelity mobile app UI mockup, single Android phone screen, 9:19 portrait, flat front view. App "Anvaddya Farms", a premium, calm farming app for Indian farmers. Pastel design system: background very light mint-white #F3FAF6, white cards with 1px pale blue border #D6E4F5 and 20px radius, soft airy shadows, pale blue icon tiles #E8F1FC with thin line icons, primary blue #1E88E5 for buttons and links, fresh green #2E9E62 for growth, navy text #0F172A, grey secondary text #64748B. Pastel accents only for status: mint #D5F0E0 healthy, peach #FFE4CC alerts, butter yellow #FFF3C4 sun. Flat pastel illustrations, no photos. Bold geometric sans headings, small numbered labels like "01", tiny uppercase grey tags ("WHEAT · DAY 42"), "Explore →" links. Rounded curved top header with greeting and location pin, notification bell, bottom navigation bar with a raised circular blue centre camera button. Hindi first with small English below, big touch targets, lots of white space, Dribbble quality.
```
Home card background line: `behind the plant a soft pastel sky (butter-yellow sun glow if sunny, lavender-grey clouds if cloudy, pale blue rain streaks if rainy)`.

Screens: Home carousel · Crop detail · Projection · Mandi · Crop price forecast · Seva grid · Land request form · Profile.

---

*Sources checked 13 Dec 2026:* data.gov.in resource pages for datasets 1–6 (API ids read from each page's API tab); LGD mirror index `ramseraph.github.io/opendata/lgd/data/metadata.json` (snapshot 2026-12-08); `lgdirectory.gov.in`; `desagri.gov.in` cost-of-cultivation archive; Geofabrik India extract; existing code in `packages/server/src/mandi.ts`, `apps/api/src/jobs/mandiImport.ts`, `packages/shared/src/models/ops.ts`. Free-tier numbers are from Cloudflare and Firebase docs as of TRD §1; recheck before D4.
