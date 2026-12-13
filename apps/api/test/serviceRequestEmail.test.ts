import { describe, expect, it } from 'vitest';
import { serviceRequestEmail } from '../src/email/serviceRequestEmail';
import { emailText } from '../src/i18n/email';

const base = {
  id: 'sr1',
  req: {
    farmerId: 'f_1',
    type: 'labour' as const,
    location: { lat: 25.758123, lng: 84.149876, accuracyM: 12.4 },
    plotId: 'p1',
    date: '2026-12-20',
    flexible: true,
    quantity: { hours: 6, workers: 4 },
    details: 'Harvest <wheat> & bundle',
    callPhone: '+919800000001',
  },
  farmer: { name: 'Ramesh Kumar', phone: '+919800000002', language: 'hi' },
  plot: { name: 'Field 1', areaAcres: 1.654 },
  place: 'Ballia, UP',
  consoleBaseUrl: 'https://console.example.test/',
  from: 'onboarding@resend.dev',
  to: 'founder@example.test',
};

describe('service request email (PRD §6.4A)', () => {
  it('subject, maps and console links, every fact in text and HTML', () => {
    const m = serviceRequestEmail(base);
    expect(m.subject).toBe('[Anvaddya] Labour request — Ballia — Ramesh Kumar');
    expect(m.to).toEqual(['founder@example.test']);
    const maps = 'https://www.google.com/maps/search/?api=1&query=25.75812,84.14988';
    const consoleUrl = 'https://console.example.test/farmers/detail?id=f_1';
    for (const part of ['sr1', 'Labour', 'Ramesh Kumar', '+919800000001', '+919800000002', 'hi', '25.75812,84.14988', 'accuracy 12 m', 'Field 1 · 1.65 acre', 'Ballia, UP', '2026-12-20 · Flexible', '6 hours, 4 workers', maps, consoleUrl]) {
      expect(m.text).toContain(part);
    }
    expect(m.html).toContain(`href="${maps.replace(/&/g, '&amp;')}"`);
    expect(m.html).toContain(`href="${consoleUrl}"`);
    expect(m.html).toContain('href="tel:+919800000001"');
    // Farmer text is escaped in HTML.
    expect(m.html).toContain('Harvest &lt;wheat&gt; &amp; bundle');
    expect(m.html).not.toContain('<wheat>');
  });

  it('works without farmer, plot or optional fields; no header injection', () => {
    const m = serviceRequestEmail({ ...base, req: { ...base.req, plotId: undefined, date: undefined, flexible: false, quantity: undefined, details: undefined }, farmer: { name: 'A\r\nBcc: x@y' }, plot: null, place: '' });
    expect(m.subject).toBe('[Anvaddya] Labour request — — — A Bcc: x@y');
    expect(m.text).toContain('Plot: —');
  });

  it('U9: land requests carry their details', () => {
    const m = serviceRequestEmail({
      ...base,
      req: { ...base.req, type: 'land_lease_out', quantity: undefined, land: { areaAcres: 3, priceRs: 25000, priceUnit: 'per_acre_year', waterSource: 'tubewell', roadAccess: true, docsReady: 'not_sure', villageIds: ['211', '212'] } },
    });
    expect(m.subject).toContain('Land: give on lease');
    expect(m.text).toContain('Land: 3 acres · ₹25,000 per acre per year · water: tubewell · road access: yes · papers ready: not sure');
    expect(m.text).toContain('Villages (LGD): 211, 212');
  });

  it('has every key in en and hi', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((s) => `${k}.${s}`) : [k]));
    expect(keys(emailText('hi')).sort()).toEqual(keys(emailText('en')).sort());
    expect(emailText('hi').heading).not.toBe(emailText('en').heading);
  });
});
