/**
 * WhatsApp Cloud API helpers (Meta). Farmer-started chats are free: the login
 * flow and quick replies happen inside the 24-hour window the farmer opens.
 */

/** "LOGIN 1234": 4 digits, as the shared `waStartRes` contract says (TRD §6.2). */
export const LOGIN_RE = /^\s*LOGIN\s+(\d{4})\s*$/i;
export const CONSENT_YES_RE = /^\s*(HAAN|HAN|HA|YES|हाँ|हां)\s*$/i;
export const STOP_RE = /^\s*(STOP|BAND|बंद)\s*$/i;

export interface WaInboundText {
  from: string; // E.164 without '+', e.g. 919876543210
  id: string;
  text: string;
  timestamp: string;
  phoneNumberId: string;
}

/** Pulls text messages (including quick-reply button taps) out of a webhook payload. */
export function parseWebhook(body: unknown): WaInboundText[] {
  const out: WaInboundText[] = [];
  const entries = (body as { entry?: unknown[] })?.entry ?? [];
  for (const entry of entries as { changes?: { value?: Record<string, unknown> }[] }[]) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const phoneNumberId = (value.metadata as { phone_number_id?: string } | undefined)?.phone_number_id ?? '';
      for (const m of (value.messages as Record<string, unknown>[] | undefined) ?? []) {
        const type = m.type as string;
        const text =
          type === 'text'
            ? (m.text as { body?: string })?.body
            : type === 'button'
              ? (m.button as { text?: string })?.text
              : type === 'interactive'
                ? ((m.interactive as { button_reply?: { title?: string } })?.button_reply?.title ?? '')
                : undefined;
        if (text) out.push({ from: String(m.from), id: String(m.id), text, timestamp: String(m.timestamp), phoneNumberId });
      }
    }
  }
  return out;
}

/** Verifies Meta's X-Hub-Signature-256 header with the app secret. */
export async function verifySignature(appSecret: string, rawBody: string, header: string | null): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEqual(expected, header.slice(7));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Free-form reply inside the 24h window the farmer opened. */
export async function sendText(cfg: { token: string; phoneNumberId: string }, toE164: string, body: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const res = await fetchImpl(`https://graph.facebook.com/v23.0/${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: toE164.replace('+', ''), type: 'text', text: { body } }),
  });
  return res.ok;
}

/**
 * A pre-approved template message (outside the 24h window; Meta charges for it). Callers must
 * check WHATSAPP_TEMPLATES_ENABLED and the farmer's `whatsapp_alerts` consent first.
 */
export async function sendTemplate(
  cfg: { token: string; phoneNumberId: string },
  toE164: string,
  template: { name: string; language: string; params: string[] },
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const res = await fetchImpl(`https://graph.facebook.com/v23.0/${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toE164.replace('+', ''),
      type: 'template',
      template: {
        name: template.name,
        language: { code: template.language },
        components: [{ type: 'body', parameters: template.params.map((text) => ({ type: 'text', text })) }],
      },
    }),
  });
  return res.ok;
}

/** Builds the wa.me deep link that opens WhatsApp with the login code ready to send. */
export function waMeLink(businessNumberE164: string, text: string): string {
  return `https://wa.me/${businessNumberE164.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** 4-digit numeric code from a CSPRNG (unique among live sessions via the code→sid index). */
export function randomCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 10_000;
  return n.toString().padStart(4, '0');
}

/** 128-bit random id, hex. */
export function randomId(bytes = 16): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
