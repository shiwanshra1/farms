import { bookingPay, cleanRef, setupDue, setupPay } from '../pay';
import { qrPath } from '../qr';

const quote = (status: 'sent' | 'accepted') => ({ lines: [{ item: 'Kit', qty: 1, unitRs: 65000 }], totalRs: 65000, subsidyRs: 20000, validTill: '2027-01-15', status });

describe('A30 UPI pay', () => {
  it('booking: pay the partner the final price once done', () => {
    const b = { id: 'bk1', status: 'done' as const, priceRs: 1400, partnerUpi: 'ravi.k@okaxis', partnerName: 'Ravi' };
    expect(bookingPay(b)).toEqual({ amountRs: 1400, payee: 'Ravi', intent: 'upi://pay?pa=ravi.k@okaxis&pn=Ravi&am=1400.00&tr=BKbk1&tn=Anvaddya%20booking%20bk1&cu=INR' });
    expect(bookingPay({ ...b, status: 'started' })).toBeNull();
    expect(bookingPay({ ...b, partnerUpi: undefined })).toBeNull();
  });
  it('setup: due = farmer share − payments; pay only up to it, only to a filled company UPI ID', () => {
    const p = { id: 'sp1', quote: quote('accepted'), payments: [{ amountRs: 5000, at: new Date(), method: 'upi' as const, confirmedBy: 'staff' as const }] };
    expect(setupDue(p)).toBe(40000);
    expect(setupDue({ ...p, quote: quote('sent') })).toBe(0);
    const payTo = { upiId: 'anvaddya@ybl', name: 'Anvaddya Farms' };
    expect(setupPay(p, payTo, 10000)?.intent).toBe('upi://pay?pa=anvaddya@ybl&pn=Anvaddya%20Farms&am=10000.00&tr=SPsp1&tn=Anvaddya%20setup%20sp1&cu=INR');
    expect(setupPay(p, payTo, 40001)).toBeNull();
    expect(setupPay(p, { upiId: '', name: 'x' }, 100)).toBeNull();
  });
  it('UPI ref: blank is fine, spaces dropped, bad refused', () => {
    expect(cleanRef('  ')).toEqual({ ok: true });
    expect(cleanRef('4123 4567 8901')).toEqual({ ok: true, ref: '412345678901' });
    expect(cleanRef('ab-12')).toEqual({ ok: false });
  });
  it('QR: a square matrix with dark modules for the intent', () => {
    const { size, d } = qrPath('upi://pay?pa=ravi.k@okaxis&pn=Ravi&am=1400.00&tr=BKbk1&tn=x&cu=INR');
    expect(size).toBeGreaterThanOrEqual(25);
    expect((size - 17) % 4).toBe(0);
    expect(d.startsWith('M0 0h1v1h-1z')).toBe(true);
  });
});

describe('A30 no payment gateway SDK', () => {
  it('the app depends on no gateway or wallet SDK (UPI intent only, §12.1)', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- reads this app's own package.json
    const pkg = require('../../../../package.json') as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(names.filter((n) => /razorpay|paytm|phonepe|cashfree|juspay|stripe|payu|instamojo|billdesk|ccavenue|braintree|paypal/i.test(n))).toEqual([]);
  });
});
