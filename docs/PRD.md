# Anvaddya Farms — Product Requirements Document (PRD)

Version 1.1 · 12 December 2026 (phased; Phase 1 defined in §4A) · Owner: Shiwansh (founder)
Companion files: `TRD.md` (how to build it), `AGENTS.md` (rules for the coding agent), `BUILD_PLAN.md` (ordered steps with acceptance criteria).

---

## 1. Product in one paragraph

Anvaddya Farms is a farming operating system for Indian farmers. It tells a farmer what to grow on their exact plot, walks them through every day of the crop, warns them about 10 days before bad weather, and brings labour, machines, farm setup, schemes, insurance and buyers to them through one app, WhatsApp, and a ground team in every zone. The MVP covers all of this for farmers across India (North, Central, West and Northeast). Only photo features and expansion outside India are "Coming soon".

## 2. Goals and success metrics

| Goal | Metric | MVP target |
|---|---|---|
| Farmers onboard and stay | Farmers onboarded | 50 across several states, then grow |
| The app is part of farm life | Weekly active farmers / onboarded | > 60% |
| Alerts save crops | Alerts acted on (Done or Book help) | > 40% of risk alerts |
| Ground services work | Bookings completed per zone per month | Grows every month |
| Setup revenue | Paid setup projects | First projects closed through the console |
| Trust and compliance | DPDP data requests closed in time | 100% within 90 days (aim 7) |

## 3. Users and roles

| Role | Surface | Can do |
|---|---|---|
| Farmer | Android app + WhatsApp + voice call | Own profile, plots, crops, logs, bookings, requests, privacy settings |
| Field agent | Android app (agent mode) | Create farmers (assisted consent), walk plot boundaries, log visits, raise requests for farmers in their zone |
| Zone manager | Web console | Everything for farmers, bookings, projects and alerts in their zones |
| Super admin (founder) | Web console | Everything: content, rules, approvals, staff, privacy operations |
| Partner (worker, machine owner, drone operator) | WhatsApp only in MVP | Receives jobs from the dispatch board; partner app is Coming soon |

A farmer may have no smartphone. Such a farmer is created by an agent and lives on WhatsApp and voice calls only. Every feature must work for that farmer through the agent or the team.

## 4. Scope

### In the MVP
Onboarding with consent; Google and WhatsApp login (linked); map land marking; soil, water and history; multi-crop recommendation with risk, investment and return; live crop timeline with care plan and daily tasks; weather risk scan with protection playbooks; alerts by app, WhatsApp and voice notes; organic toolkit; bookings (labour, machines, expert visit) via a dispatch board; farm setup projects with quotes; mandi prices and trends; sell-produce requests; schemes (central + state) with help to apply; insurance desk (enrol and claim help); harvest feedback; offline use; full admin console; DPDP privacy features; multi-language (Hindi, English, Punjabi, Marathi, Gujarati, Bengali, Assamese to start) and multi-state data.

### Coming soon (show the screen with a "Coming soon" badge and a "Notify me" switch)
Crop Doctor (photo disease detection), build photos and document uploads, AI voice assistant, partner app, drone booking, in-app payment gateway, processing brand and buyer marketplace, organic and carbon certification, expansion outside India.

### Out of scope
iOS app (later), web app for farmers, Aadhaar or bank-detail collection.

## 4A. Phases

> **Phase 2 is current (founder, 18 Dec 2026).** Phase 1 and 1.1 are shipped (release 0.2.1). The founder merged the old Phase 2 and Phase 3 into one phase, added new features and approved `docs/PHASE_2_SPEC.md` (decisions D1–D13) plus D14 (pilot regions in four waves, `docs/PHASE_2_ROADMAP.md`) and D15 (photo and document uploads in the next phase). Where this document and `PHASE_2_SPEC.md` disagree, **the spec wins**. The whole phase ships as one release, 0.3.0. Still Coming soon after it: Crop Doctor, photos and uploads, the assistant, processing brand, certification, outside India, and the Marketplace centre button (spec §15).

The founder picked the Phase 1 features below (12 Dec 2026). **Build only Phase 1.** Everything else in this document is described so the design leaves room for it, but it is out of scope until the founder starts that phase. Where a later-phase feature has an entry point in the UI, show a "Coming soon" tile instead.

### Phase 1 (current)

| # | Feature | Screens | Notes for Phase 1 |
|---|---|---|---|
| 1 | Google login + consent (DPDP) | F02, F03, F37 (minimal) | Consent record, privacy notice, minimal "My data and privacy" (see §6.6) |
| 2 | WhatsApp login | F03 | Reverse OTP (free), linked to the same account as Google |
| 3 | Hindi + English | all | Only `hi` and `en`. The i18n system must still allow adding languages later |
| 5 | Mark land on map + soil type | F05, F06, F13, F14 | Tap-corners and walk modes |
| 6 | Farm profile (past crops, water) | F04, F07, F08, F09 | |
| 7 | Multi-crop recommendations (risk, investment, return) | F15, F16, F17 | Drafted by the engine, approved in the console |
| 8 | Growing-plant crop timeline | F18, F19, F20 | Rive plant + care plan |
| 9 | Stage alerts (weeding, spraying) | F10, F40 | Computed on device from care plans; local notification on the due day |
| 10 | Weather + 10-day risk alerts | F10, F11, F12 | Daily scan per H3 cell; risk alerts approved in the console |
| 11 | Flood/drought regional planning | inside F15 | District risk calendars (flood, drought, hail, heat, frost windows) feed the recommender and show as reasons |
| 12 | Mandi prices + trend forecasts | F31, F32 | Phase 1 forecast = same-month median of the last 3 years plus the direction of the recent trend, shown as an "expected range", never a promise |
| 20 | Insurance + scheme finder | F34, F35 | Eligibility from profile + state; "Help me apply / enrol / claim" opens the Request a service form |
| 25 | WhatsApp alerts | — | Risk and stage alerts on WhatsApp for farmers who opted in. Business-started template messages cost about ₹0.115 each and need a payment method on Meta, so the template sender sits behind `WHATSAPP_TEMPLATES_ENABLED` (default `false`). While it is off, alerts go by push, and WhatsApp replies are sent only inside the free 24-hour window after a farmer messages |
| 28 | Farmer onboarding + list (console) | C05, C06 (basic) | Staff add a farmer, import CSV, see the list and a basic profile page |
| 29 | Approval queue | C03 | Recommendations and risk alerts |
| 32 | Analytics dashboard | C02 | KPIs and plots map |
| — | **Request a service form** (new) | F24, F25 | See §6.4A. One GPS-tagged form for labour, equipment, drones, integrated farm, hydroponics, farmhouse and other services; emails the founder through Resend; the team handles it offline |

Also in Phase 1 because the law or the app needs them: Today screen (F10), notifications inbox (F40), profile and settings (F36), "Contact us" (F38, same email route), Coming soon screens, offline cache, console login (C01).

Content (crops, care plans, risk calendars, schemes, thresholds, notices) is edited as JSON files in `packages/content` and published with a script in Phase 1; console content editors come later.

**Phase 1 screen list.** Farmer app: F01–F20, F24 (Request a service), F31, F32, F34–F38, F40, F41–F42 (Coming soon). Console: C01, C02, C03, C05, C06 (basic). Nothing else.

### Everything else stays visible in the interface as "Coming soon"

The full vision must show in Phase 1, without any logic behind it. Every later-phase feature appears as a card, tile or sidebar entry with a "Coming soon" badge. Tapping it opens one shared Coming soon screen (F41 pattern) with the feature's name, a one-line description, an illustration, and a **Notify me** switch (saved as `users/{uid}.notifyMe[]`).

| Where | Coming soon entries |
|---|---|
| Today (F10) | "Crop Doctor" quick card; "Ask the assistant" mic button |
| My Farm (F14, F19) | Log a problem, Log harvest, Harvest feedback, Next season (rotation), Organic toolkit |
| Seva (F24) | Under the request tiles, a row "Coming soon in the app": Book and track workers, Drone booking, Setup projects with quotes, Pay in the app |
| Mandi (F31) | Sell my produce, Buyers near me, Anvaddya brand (processing) |
| Me (F36) | Add my policy, Nominate someone, More languages (Punjabi, Marathi, Gujarati, Bengali, Assamese and dialects), Organic and carbon certification |
| Agent and partner | "Field agent mode" and "Partner app" cards on F36 |
| Global | "Anvaddya outside India" on the About screen |
| Console sidebar | Every later page listed greyed with a "Soon" badge: Support inbox, Plots map, Zones and staff, Crop library, Care plan builder, Rules and test bench, Risk calendars, Weather centre, Broadcasts, Templates and voice notes, Bookings dispatch, Partners, Rate cards, Setup pipeline, Mandi and buyers, Schemes desk, Insurance desk, Privacy operations, Translations, Crop Doctor review. Each opens a simple Coming soon page |

### Phase 2 (later)
Field agent mode (A01–A07) and group onboarding; more languages (pa, mr, gu, bn, as) and dialect voice notes; console content editors (C09–C12, C24); broadcasts and templates (C14, C15); weather and risk centre page (C13); crop logs beyond "task done" and harvest feedback (F21, F39); rotation (F22); organic toolkit (F23); privacy operations page (C23); zones and staff page (C08); plots map editing (C07); support inbox (C04).

### Phase 3 (later)
In-app bookings with dispatch board, partners and rate cards (F25–F27 as bookings, C16–C18) replacing the email form; setup projects with quotes and payments (F28–F30, C19); sell my produce (F33); UPI payments; mandi and buyers page (C20); scheme and insurance desks (C21, C22).

### Coming soon (no build)
Crop Doctor and all photo features, AI assistant, partner app, drone operations, payment gateway, processing brand and marketplace, organic and carbon certification, expansion outside India.

## 5. Principles that apply to every feature

1. **Human in the loop.** Crop recommendations and risk alerts are drafted by the system and approved in the console before a farmer sees them. A per-type "Auto-send" switch exists but is off by default.
2. **Concierge behind the button.** Bookings, setup, scheme, insurance and sell requests create a record the team acts on from the console. The farmer always sees a clear status.
3. **Works for someone who can't read.** Icon + one word on every button, a speaker icon on every card, voice notes on WhatsApp.
4. **Region-aware, never hard-coded.** Every crop, season, risk, scheme, price and message is tied to a state, district, zone or agro-climatic region and a language.
5. **Cheap phone, weak network.** Works on a 6-inch 720p Android with 3 GB RAM; core screens work offline.
6. **Privacy by default.** Collect only what a purpose needs; optional purposes off until the farmer turns them on.

## 6. Farmer app — features, screens and buttons

Navigation: bottom tabs **Aaj (Today) · Mera Khet (My Farm) · Seva (Book help) · Mandi (Market) · Main (Me)**. Floating **mic** button (MVP: books a call-back; label "Talk to us") and **camera** button (opens Crop Doctor Coming soon screen). Tab labels are translated; Hindi shown here.

### 6.1 Onboarding (F01–F09)

| ID | Screen | Content | Buttons / inputs | Rules |
|---|---|---|---|---|
| F01 | Language | Tiles with audio, ordered by device location (state language first) | One tile per language; speaker on each | Saved locally before login; changeable later |
| F02 | Privacy and consent | Short notice in chosen language with audio; list of purposes | Listen · Read in full · switches for optional purposes (WhatsApp alerts, Research, Offers), all OFF until the farmer turns them on · **I agree** | Cannot continue without agreeing to the core purpose. Writes a consent record (notice version, purposes, language, method=app, timestamp) after login |
| F03 | Sign in | Two large buttons | **Continue with Google** · **Verify on WhatsApp** | See §6.12 for flows |
| F04 | About you | Name, state, district, village (searchable list), "I am 18 or older" checkbox | Next | Under-18 cannot proceed |
| F05 | Mark land | Satellite map centred on GPS | **Use my location · Tap corners · Walk the boundary · Undo point · Clear · Save plot · Add another plot** | Area shown live in acre and the state's local unit. Min 3 points. Walk mode records a GPS point every 5 m or 3 s; accuracy shown. Polygon must not self-intersect |
| F06 | Soil | Soil type guessed from location, illustration | **Yes, like this · No, show others · Not sure** | Stores soil type and source (`guess`, `farmer`, `test`) |
| F07 | Water | Icons: canal, tube well, pond, borewell, rain only | Multi-select, Next | At least one |
| F08 | History | Last two seasons: crop chips, yield (bags/acre or quintal/acre), problems (flood, drought, pests, hail, disease) | Skip · Save | Optional |
| F09 | Alerts | Channels | **App · WhatsApp · Voice call** (multi) · Finish | Leads to F10 |

### 6.2 Today (F10–F12)

| ID | Screen | Content | Buttons |
|---|---|---|---|
| F10 | Today (home) | Greeting; weather strip (today + 3 days, red badge if any risk in next 10 days); top alert card; today's tasks (from care plans); crop cards with the animated plant ("Day 34 of 110 · Flowering"); one price nudge | Alert card: **Done · Book help · Remind me tomorrow · Listen**. Task row: **I did it · Book help · Listen**. Crop card opens F19 |
| F11 | Alert detail | Threat, dates, affected crops, protection steps from the playbook | **I've done this · Book protection help · Call the team · Listen** |
| F12 | Weather (10 days) | Daily rows: icon, rain mm, min/max °C, wind; risk days highlighted | Tap day for detail |

Home loads from one document (`home/{farmerId}`) and the cached content bundle. If offline, show cached data with an offline banner.

### 6.3 My Farm (F13–F23)

| ID | Screen | Content | Buttons |
|---|---|---|---|
| F13 | Plots list | Cards with mini-map, area, current crops | **Add plot · Open** |
| F14 | Plot detail | Map, soil, water, history, running crops | **Edit boundary · Edit soil/water · Plan this season · Add a running crop** |
| F15 | Plan this season | Recommendation status. If none: **Ask for a plan** (creates a recommendation request). If pending: "Our team is preparing your plan". If approved: one card per crop with Fit (High/Medium/Low), Risk %, Investment ₹/acre, Expected return ₹/acre, Care level, verdict (Recommended / Good backup / Good add-on / Avoid + reason), two-line explanation, suggested mix | Per card: **Why this? (audio) · Compare · Select**. Footer: **Start season** |
| F16 | Compare crops | 2–3 selected crops side by side | Back |
| F17 | Start season | For each selected crop: sowing date (default today), area split (slider, sums to plot area) | **Start** → creates `cropPlans` |
| F18 | Add a running crop | Crop picker, variety (optional), sowing date in the past | **Save** → timeline starts at the right day |
| F19 | Crop timeline | Rive plant at current stage over a sky matching today's forecast; stage name; day X of Y; upcoming tasks (7 days); recent logs | **Log action · Log problem · Log harvest · Care plan · Listen** |
| F20 | Care plan | All tasks by day/stage, organic option first, quantities | Mark done per task |
| F21 | Log | Action / problem / harvest form: type chips, date, notes (voice-to-text later), yield and price for harvest | Save |
| F22 | Next season | Rotation suggestion for this plot | **Plan next season** |
| F23 | Organic toolkit | Recipes (manure, compost pit, neem spray, jeevamrut, gobar gas) as picture + audio steps | Listen · Share on WhatsApp |

Care tasks are computed on the device from the care template and sowing date. Spraying tasks move by one day if rain ≥ 5 mm is forecast that day.

### 6.4 Seva — bookings and setup (F24–F30) — Phase 3 (Phase 1 uses the form in §6.4A)

| ID | Screen | Content | Buttons |
|---|---|---|---|
| F24 | Service grid | Labour · Tractor · Rotavator · Sprayer · Harvester · Expert visit · Farm setup · Drone (Coming soon) | Tap a tile |
| F25 | Booking form | Plot, date, slot (Morning/Afternoon/Full day), hours or acres, number of workers; price estimate from the zone rate card | **Confirm booking** |
| F26 | Booking status | Timeline Requested → Assigned (partner name + phone) → On the way → Done → Paid → Rated | **Call partner · Cancel (before Assigned) · Pay by UPI (shows QR / UPI intent) · Rate (1–5 stars + chips)** |
| F27 | My bookings | Active and past | Open |
| F28 | Farm setup catalog | Integrated farm, drip irrigation, hydroponic towers, compost pit, gobar gas, fish pond, poultry unit, custom farmhouse; each with what it is, typical cost range, subsidy hint | **Request a survey** |
| F29 | Request survey | Plot, preferred dates, notes | Submit |
| F30 | Setup project | Stages Survey → Design → Quote → Finance → Build → Care; quote lines with subsidy deductions; payments; next step | **Accept quote · Ask a question · Pay by UPI** |

### 6.4A Request a service — Phase 1 (F24, F25)

Phase 1 replaces in-app bookings and setup projects with one simple form. The farmer asks; the founder gets an email; the team arranges it offline and calls the farmer.

**F24 Seva tab — service grid.** Tiles (icon + word): **Labour · Tractor / equipment · Drone spraying · Integrated farm setup · Hydroponic towers · Drip irrigation · Farmhouse · Expert visit · Scheme / insurance help · Other**. Each opens F25 with the type preselected. Scheme and insurance screens (F34, F35) open F25 with type `scheme_help` or `insurance_help` and the scheme ID prefilled.

**F25 Request form.**

| Field | Input | Rules |
|---|---|---|
| Service | Preselected, changeable | Required |
| Where | "Use my current location" (GPS, default) or pick one of my plots | Required. Store lat/lng (5 decimals), accuracy in metres, plot ID if picked, district |
| When | Date picker + "Flexible" switch | Optional |
| How much | Contextual: hours / workers (labour), acres (drone, tractor), plot area prefilled (setup) | Optional |
| Details | Text box with voice-typing hint | Optional, max 500 characters |
| Phone to call | Prefilled from account, editable | Required, E.164 |
| Consent line | "We will share this with our team to arrange the service" | Shown, not a checkbox; covered by the core purpose |

Buttons: **Send request · Cancel**. After sending: a success screen "We got your request. Our team will call you within 24 hours." with **Call us now · Done**, and the request appears under "My requests" in F36 with status `sent` (staff can change it to `in_progress`, `done` or `closed` from the console farmer page).

**What happens behind it.** The app writes `serviceRequests/{id}` in Firestore, then calls `POST /v1/service-requests/:id/notify`. The Worker sends an email to the founder's address through the Resend API with: request ID, service, farmer name and phone, language, Google Maps link and lat/lng, plot area, district/state, requested date, details, and a link to the farmer's console page. Subject: `[Anvaddya] <Service> request — <District> — <Farmer name>`. If the email fails, the request stays saved with `emailStatus: 'failed'` and the Worker retries on the next cron run. Limit: 5 requests per farmer per day (Resend free plan allows 100 emails a day).

"Contact us" (F38) uses the same route with type `contact`, and privacy requests from F37 (download, delete, complaint) use it with types `privacy_access`, `privacy_erasure`, `privacy_grievance`.

### 6.5 Mandi (F31–F33)

| ID | Screen | Content | Buttons |
|---|---|---|---|
| F31 | Mandi prices | Today's modal/min/max price for the farmer's crops at the 3 nearest mandis (by district mapping) with date | Change crop · Change mandi |
| F32 | Price trend | Last 3 seasons line chart per crop + mandi, seasonal note | — |
| F33 | Sell my produce | Crop, quantity (quintal), ready date, expected price | Submit → creates a `requests` item (type `sell`) |

### 6.6 Me (F34–F40)

| ID | Screen | Content | Buttons |
|---|---|---|---|
| F34 | Schemes for me | Central + state schemes where the profile matches eligibility rules; each with audio explainer, documents needed, official link | **Help me apply** (creates request type `scheme`) |
| F35 | Insurance | Seasonal enrolment deadlines for the farmer's state and crops (e.g. PMFBY), farmer's recorded policies, claim steps after a loss | **Help me enrol · Help me claim · Add my policy** |
| F36 | Profile & settings | Name, village, language, alert channels, linked logins (Google, WhatsApp) | **Link Google · Link WhatsApp · Sign out** |
| F37 | My data and privacy | What we hold (summary), consent switches per purpose, notice version | **Download my data · Correct my data · Delete my account · Nominate someone · Raise a complaint · Read privacy notice** |
| F38 | Help | Call, WhatsApp, past tickets | **Call us · WhatsApp us · New ticket** |
| F39 | Harvest feedback | After a crop plan ends: yield, price received, what went wrong, rating of advice | Submit |
| F40 | Notifications | Inbox of all alerts and status updates | Open |

**Phase 1 versions of these screens.** F34 and F35: **Help me apply / enrol / claim** opens the Request a service form (§6.4A); "Add my policy" is Phase 2. F36 adds **My requests** (list of service requests and their status). F37 shows a summary of what we hold, consent switches (WhatsApp alerts, research, offers), the privacy notice, and three buttons that send a privacy request through the email route: **Download my data · Delete my account · Raise a complaint**; the founder handles them by hand within 90 days (aim 7). "Correct my data" = edit the profile directly; nomination is Phase 2. F38 is a **Contact us** form plus **Call us · WhatsApp us**. F39 is Phase 2.

### 6.7 Coming soon screens

| ID | Screen | Shows |
|---|---|---|
| F41 | Crop Doctor | What it will do, "Notify me" switch, **Talk to an expert** (call-back request) |
| F42 | Assistant | "Coming soon", **Request a call-back** |

### 6.8 Field agent mode (A01–A08) — Phase 2

Agent mode appears when the signed-in user has role `agent`. Bottom tabs: **Farmers · Tasks · Me**.

| ID | Screen | Buttons / rules |
|---|---|---|
| A01 | My farmers | Search, filter by village; **Add farmer** |
| A02 | Add farmer | Name, phone, village, smartphone yes/no; **Play notice** (audio in farmer's language); assisted consent: farmer sends "HAAN" from their own WhatsApp to the business number, or the agent records "verbal consent with witness" (flagged for re-confirmation by WhatsApp later). Farmer cannot be saved without a consent record |
| A03 | Walk boundary | Same as F05 on behalf of the farmer |
| A04 | Log visit | Purpose, notes, outcome, next visit date |
| A05 | Raise request | Booking, scheme, insurance, sell, setup survey for a farmer |
| A06 | Group onboarding | Village/FPO name, then add many farmers quickly (repeat A02 with village prefilled) |
| A07 | My tasks | Tasks assigned from the console (call farmer X, survey plot Y) with **Done** |
| A08 | Partner mode | Coming soon |

### 6.9 WhatsApp channel

- Every alert a farmer has opted into also goes to WhatsApp as a utility template with quick-reply buttons **Done · Book help · Call me**. Replies update the same records as the app.
- Voice notes: the top 40 alert types are recorded per language/dialect and sent as audio.
- Inbound text "STOP" withdraws the WhatsApp-alerts consent; "HAAN" confirms an assisted consent; "LOGIN xxxx" verifies login.
- Farmers without the app can reply "BOOK" to get a call-back.
- Sending business-initiated templates costs money and needs a payment method on Meta. Until that exists, WhatsApp is used for login, consent and farmer-initiated chats only, and alerts go by push and voice call by the team. Build the sender behind a feature flag `WHATSAPP_TEMPLATES_ENABLED`.

### 6.10 Voice

- Every card has a speaker icon. MVP plays pre-recorded audio from the content bundle (by key and language) or falls back to on-device text-to-speech (`expo-speech`) in the chosen language if available.
- The team can place voice calls manually from the console's call list (no telephony integration in MVP).

### 6.11 Offline

Works offline: Today (last home doc), plots, crop timelines, care plans, organic toolkit, weather (last fetched), notifications. Offline writes (logs, task done, booking request, plot edits) queue in Firestore's offline cache and sync on reconnect. Show an offline banner that says what works.

### 6.12 Login and account linking

- **Google:** native Google sign-in → Firebase credential → sign in.
- **WhatsApp (reverse OTP, free):** app calls the API for a session → shows "Send this code" with **Verify on WhatsApp** (opens `https://wa.me/<number>?text=LOGIN%20<code>`) → farmer sends → webhook verifies → app polls → receives Firebase custom token → signs in. Session expires in 10 minutes.
- One person = one account. A verified phone or email maps to one `uid`. If an agent created the farmer earlier, the farm profile is attached on first verification.
- Linking: from F36 a Google user can verify WhatsApp (attaches phone) and a WhatsApp user can add Google (links credential).

## 7. Admin console — pages and buttons

Left sidebar grouped as below. Zone picker at the top filters every page; global search by name, phone, village. Every write is audit-logged.

| ID | Page | Content | Buttons |
|---|---|---|---|
| C01 | Login | Google sign-in; only users with a staff role | — |
| C02 | Dashboard | KPI tiles (farmers vs target, weekly active, crops running, alerts sent/acted, open bookings, setup pipeline ₹, open data requests), map of plots coloured by crop or risk, today's to-do counts | Each tile links to its page |
| C03 | Approvals queue | Draft recommendations, draft alerts, (later) diagnoses; each with reasons and the farmer context | **Approve · Edit and approve · Reject with note**; per-type **Auto-send** switch |
| C04 | Support inbox | WhatsApp messages, app tickets, call-back requests | **Reply · Mark called · Create booking · Create request · Assign** |
| C05 | Farmers | Table with filters (state, district, zone, village, crop, stage, last active, smartphone, channel) | **Add farmer · Import CSV · Group onboarding · Export CSV** |
| C06 | Farmer 360 | Profile, consents, plots map, crop plans, logs, alerts, bookings, projects, requests, notes, data requests | **WhatsApp · Mark called · Add note · Request a plan · Add running crop · View as farmer** |
| C07 | Plots map | All plots with zone and H3 overlay | **Edit boundary · Override soil · Mark flood-prone** |
| C08 | Zones and staff | Zones (set of H3 cells + district), staff with roles | **New zone · Invite staff · Change role · Deactivate** |
| C09 | Crop library | Crops with names per language, regional variants (agro-region → sowing windows per season, varieties, duration, water need, soils, cost/acre, yield/acre, tolerances), stages | **New crop · Duplicate · Preview as farmer** |
| C10 | Care plan builder | Tasks by day offset from sowing per crop variant; each task: type, title per language, organic option, quantity, audio key | **Add task · Reorder · Preview** |
| C11 | Recommendation rules & test bench | Weights; pick any plot to see ranked crops and reasons | **Run for plot · Save weights** |
| C12 | Risk calendars | Per district: threat, window (start–end day-of-year), frequency (1 in N years), notes | **Add window · Import CSV** |
| C13 | Weather & risk centre | Upcoming risk events by zone/cell for next 10 days, thresholds per threat, playbook editor | **Draft alerts for affected farmers · Mark false alarm · Edit thresholds** |
| C14 | Alerts & broadcasts | Compose to a segment (state, district, zone, crop, stage, channel), schedule, delivery report | **Preview · Send for approval · Schedule** |
| C15 | Templates & voice notes | WhatsApp template list (name, language, status), voice note library by key × language | **Upload voice note · Add template** |
| C16 | Bookings dispatch | Kanban: New → Assigned → On the way → Done → Paid; filters | **Assign partner (suggests nearest verified, best-rated) · Message partner (WhatsApp deep link) · Reschedule · Cancel · Mark paid** |
| C17 | Partners | Name, phone, skills, machines, area, verified, rating, jobs | **Add partner · Verify · Suspend** |
| C18 | Rate cards | Price per hour/acre/day per service per zone | **Edit** |
| C19 | Setup pipeline | Kanban by stage with ₹ value; project page with quote builder (catalog items, quantities, unit prices, subsidy lines), payments, care checklist | **Schedule survey · Create quote · Share quote (PDF via WhatsApp link) · Mark accepted · Record payment · Next stage** |
| C20 | Mandi & buyers | Mandi price import status, mandi ↔ district mapping, buyers list | **Re-run import · Map mandi · Add buyer** |
| C21 | Schemes & applications | Scheme catalog (central/state, eligibility rules, documents, links, language text), requests by status | **New scheme · Update status** |
| C22 | Insurance desk | Enrol/claim requests, state-season deadlines | **Update status · Add deadline** |
| C23 | Privacy operations | Data requests (access, correction, erasure, nomination, grievance) with due dates; consent log | **Export data · Apply correction · Run deletion · Reply · Close** |
| C24 | Translations | Every UI string and content string by language, missing-translation report | **Edit · Mark reviewed · Publish content bundle** |
| C25 | Settings & audit log | Feature flags, WhatsApp settings, notice versions, audit log viewer | **Publish new notice version** |
| C26 | Crop Doctor review | Coming soon |

## 8. Recommendation, risk and alert logic (product rules)

**Crop mix (runs when a farmer or agent asks for a plan):**
1. Candidate crops = variants for the plot's agro-region whose sowing window contains the target sowing date (± 15 days).
2. Drop crops whose water need exceeds the plot's water sources, or whose growing period overlaps a district risk window the crop does not tolerate.
3. Score 0–100 = weighted sum of soil fit, water fit, risk (from risk calendar frequency × crop tolerance), margin (expected yield × median mandi price of last 3 seasons − cost/acre), farm history (penalise last season's crop for rotation; penalise crops that failed before).
4. Risk % = max over overlapping windows of (1 / frequency) × (1 − tolerance), as a percentage, rounded to 5.
5. Mix = top 2–3 with different risk profiles; area split proportional to score, adjustable by farmer.
6. Explanation = template sentences per reason in the farmer's language.
7. Status `draft` → admin approves → farmer notified.

**Weather risk scan (daily, per H3 cell with active plots):** fetch forecast, evaluate thresholds per day for 10 days (defaults: heavy rain ≥ 64.5 mm/day, very heavy ≥ 115.6 mm/day, wind ≥ 40 km/h, heat max ≥ 40 °C, cold min ≤ 4 °C, frost ≤ 2 °C; hail flagged from convective/thunder codes), combine with running crops' stage sensitivity → risk events → draft alerts per affected farmer with the playbook steps → approval → send.

**Care-plan tasks:** due date = sowing date + day offset; shown on Today on the due date and the day before; overdue tasks stay for 3 days.

## 9. Content (managed in the console, shipped as a bundle)

States, districts, agro-climatic regions; 20 starter crops with regional variants (wheat, paddy, maize, mustard, sugarcane, cotton, soybean, chana, arhar, moong, bajra, jowar, groundnut, potato, onion, tomato, ginger, tea, pineapple, orange); care templates; stages; playbooks for 7 threats; risk calendars for launch districts; central schemes (PM-KISAN, PMFBY, KCC, PMKSY, PMMSY) and state schemes for launch states; organic recipes; UI strings; voice-note keys. The founder fills real agronomic values; the agent builds the editors and seed scripts with clearly marked placeholder values.

## 10. Privacy (DPDP Act 2023 and Rules 2025)

- Notice before collection, in the user's language, itemising data, purposes, sharing, rights, withdrawal, grievance contact and the right to complain to the Data Protection Board.
- Purposes: `core` (required), `whatsapp_alerts`, `research_pseudonymised`, `offers` (off by default). Each consent stored with notice version, language, method (`app`, `whatsapp`, `agent_verbal`), timestamp; withdrawal equally easy.
- Rights: access (export JSON + readable summary), correction, erasure, nomination, grievance — each tracked with a due date 90 days after receipt; target 7 days.
- Retention: profile/farm data until deletion or 3 years of inactivity (warn first); financial records as tax law requires; logs at least 1 year; login sessions minutes.
- Erasure within 30 days of request, including auth user and indexes; one audit line.
- No Aadhaar, bank details, photos, caste, religion or health data in MVP. Users must be 18+.
- Breach runbook: notify affected users without delay; report to the Board (detailed report within 72 hours per the Rules — confirm with counsel).
- Personal data stored in Firestore `asia-south1` (Mumbai).
- Phase 1: service and privacy requests are emailed to the founder through Resend (an email processor). The email holds only what the request needs (name, phone, location, service, details). Name Resend and Cloudflare in the privacy notice as processors. Delete those emails from the inbox once the request is closed and the retention period ends.
- Legal review of notice and terms before public launch.

## 11. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Cold start < 4 s and Today render < 1.5 s on a 3 GB RAM Android; console pages < 2 s |
| Data budget | App open ≤ 2 Firestore reads typical (home doc + delta); content bundle cached with ETag |
| Offline | As §6.11 |
| Accessibility | Tap targets ≥ 56 dp; contrast WCAG AA; every card has audio; no text-only instructions |
| Languages | All strings through i18n keys; no hard-coded text; Noto Sans for all scripts |
| Security | Firestore rules least-privilege; secrets only in Workers; staff 2-step verification |
| Cost | ₹0/month on Firebase Spark + Cloudflare free until ~3,000 daily active farmers |
| Observability | Crash reporting, screen analytics without personal data |

## 12. Design direction

Calm, warm, premium — like a good banking app, not a government form. Leaf green primary, warm cream background, soil brown secondary text, turmeric for to-dos, sky blue for weather, red only for danger. Noto Sans family, body 17–18 pt. Rounded cards, one primary action per card, icon + one word on buttons, skeleton loaders, friendly empty states, illustrated crops/soils/services in one consistent style. Signature moment: the Rive plant growing at the current stage in front of a sky that reflects today's forecast. Small leaf burst + haptic on task done. Rupee formatting with Indian grouping; land in local unit with acre beside it. Console: same tokens, dense tables.

## 13. Open items the founder will supply

Launch states and districts; real crop variant values; risk calendars; scheme rules for launch states; voice-note recordings; WhatsApp Business number and Meta app; Google Play developer account; privacy notice text reviewed by a lawyer; grievance officer contact.
