/** Resend email API (TRD §5; free plan: 100 emails a day). The key is a Worker secret only. */
export interface EmailMessage {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}

export class EmailError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'EmailError';
  }
}

/**
 * Sends one email. `idempotencyKey` makes a repeated call within 24 hours return the first result
 * instead of sending twice. Returns Resend's email id. Error messages never include the body.
 */
export async function sendEmail(
  apiKey: string,
  msg: EmailMessage,
  idempotencyKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
    body: JSON.stringify(msg),
  });
  if (!res.ok) throw new EmailError(res.status, `Resend ${res.status}`);
  const body = (await res.json()) as { id?: unknown };
  if (typeof body.id !== 'string') throw new EmailError(502, 'Resend: no id');
  return body.id;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);
