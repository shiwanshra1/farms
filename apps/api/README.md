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
