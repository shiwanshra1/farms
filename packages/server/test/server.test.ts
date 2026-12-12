import { describe, expect, it } from 'vitest';
import { decodeFields, encodeFields, LOGIN_RE, parseWebhook, verifySignature, waMeLink } from '../src';

describe('firestore codec', () => {
  it('round-trips nested values', () => {
    const d = new Date('2027-01-01T00:00:00Z');
    const data = { a: 1, b: 1.5, c: 'x', d: [true, null], e: { f: d } };
    expect(decodeFields(encodeFields(data))).toEqual(data);
  });
});

describe('whatsapp', () => {
  it('parses LOGIN messages from a webhook', () => {
    const body = {
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: '123' },
                messages: [{ from: '919876543210', id: 'wamid.1', timestamp: '1', type: 'text', text: { body: 'LOGIN 482193' } }],
              },
            },
          ],
        },
      ],
    };
    const [m] = parseWebhook(body);
    expect(m?.from).toBe('919876543210');
    expect(LOGIN_RE.exec(m!.text)?.[1]).toBe('482193');
  });
  it('verifies HMAC signatures', async () => {
    const secret = 's3cret';
    const raw = '{"x":1}';
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    expect(await verifySignature(secret, raw, `sha256=${mac}`)).toBe(true);
    expect(await verifySignature(secret, raw, 'sha256=00')).toBe(false);
  });
  it('builds wa.me links', () => {
    expect(waMeLink('+91 90000 00000', 'LOGIN 123456')).toBe('https://wa.me/919000000000?text=LOGIN%20123456');
  });
});
