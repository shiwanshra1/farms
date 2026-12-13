# apps/api

Lane: **app (Claude Code)**. Cloudflare Worker (Hono). Created in step B1.

Only the app agent edits this folder. See `AGENTS.md` and `coordination/STEPS.md`.

## Deploy (B14)

Cloudflare Workers Free + Firebase Spark only. Run from `apps/api` unless noted. Nothing here prints a secret.

**Founder, once:**
1. Firebase console → Firestore Database → Create database → Native mode → **asia-south1**.
2. `npx wrangler login` (Cloudflare Free account).

**Then (the app agent runs these):**
1. `npx wrangler kv namespace create KV` and `npx wrangler d1 create anvaddya` → put the two ids in `wrangler.jsonc`.
2. `npx wrangler d1 migrations apply DB --remote`.
3. Secrets, one by one, from `.dev.vars` (`npx wrangler secret put <NAME>`): `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `DATA_GOV_IN_API_KEY`, `RESEND_API_KEY`, `REQUEST_EMAIL_TO`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_NUMBER`, and `SENTRY_DSN` if there is one.
4. Set `ALLOWED_ORIGINS` and `CONSOLE_BASE_URL` in `wrangler.jsonc` to the Pages console URL.
5. `npx wrangler deploy` → note the `*.workers.dev` URL; check `GET /v1/health`.
6. Firestore rules and indexes, from the repo root: `npx firebase deploy --only firestore:rules,firestore:indexes --project anvaddya-farms`.
7. Content: `pnpm content:publish` (to the remote KV).
8. Meta: webhook URL `https://<worker>/v1/whatsapp/webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to `messages`.
9. The console and the legal page go to Cloudflare Pages (console track builds them; deploy with `npx wrangler pages deploy`).

**Error reports:** with `SENTRY_DSN` set, unhandled API errors and failed cron jobs send the error type, a scrubbed message and the route or job, never bodies, tokens or personal data (`src/lib/sentry.ts`).

**Audit log:** every staff mutation writes one `audit_log` row in D1 (ids only): role changes, plan approvals, risk decisions, manual job runs, and the console's own Firestore writes through `POST /v1/admin/audit`.

## data.gov.in datasets (D0, probed 13 Dec 2026)

Probe any dataset with `pnpm --filter @anvaddya/api datagov:probe -- <resource-id> [Field=value ...] [--sort Field] [--max-limit]`. It reads `DATA_GOV_IN_API_KEY` from `.dev.vars` and never prints it (`redactApiKey`; Sentry's `scrub` also removes `api-key=` values).

All five accept `limit=1000` (≈0.8–2.4 s per page), `filters[Field]=value` on keyword fields (exact match, no date ranges) and `sort[Field]=desc`. Keep to about 1 request per second.

| # | Dataset | Resource id | Rows | Fields (as returned) | Latest data | Use |
|---|---|---|---|---|---|---|
| 1 | Current daily mandi prices (Agmarknet) | `9ef84268-d588-465a-a308-a864a43d0070` | ~9,100 per day, all India | `state, district, market, commodity, variety, grade, arrival_date (DD/MM/YYYY), min_price, max_price, modal_price` (numbers) | today | daily import (10 pages of 1,000) |
| 2 | Variety-wise daily market prices (history) | `35985678-0d79-46b4-9ed6-6f13308a1d24` | 83.7 M (2006 →) | `Arrival_Date (DD/MM/YYYY), State, District, Market, Commodity, Commodity_Code, Variety, Grade, Min_Price, Max_Price, Modal_Price` (prices as strings or numbers) | yesterday | price history; filter `State`+`District`+`Commodity`, `sort[Arrival_Date]=desc`, page back 5 years (e.g. Ballia wheat: 10,898 rows in all) |
| 3 | District-wise, season-wise crop production | `35be999b-0208-4354-b557-f6ca9a5355de` | 246 k | `state_name, district_name, crop_year, season, crop, area_, production_` | 2015 | district yield factor only (old) |
| 4 | Daily district-wise rainfall (NRSC VIC) | `6c05cd1b-ed59-40c2-bc31-e314f39c6971` | 3.4 M | `State, District, Date (YYYY-MM-DD), Year, Month, Avg_rainfall, Agency_name` | 2025-06-30 | not for live advice (18 months old) |
| 5 | Daily soil moisture (NRSC VIC) | `4554a3c8-74e3-4f93-8727-8fd92161e345` | 1.7 M | `State, District, Date, Year, Month, Avg_smlvl_at15cm, Agency_name` | 2025-06-30 | not for live advice (18 months old) |

Notes: state names follow Agmarknet ("Keralam"), district names carry extras ("Kozhikode(Calicut)"), so match them to LGD with the district map (D4). Filters on `Field.keyword` return nothing; use the plain field name.
