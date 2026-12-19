import { describe, expect, it } from 'vitest';
import { upiIntent, upiRef } from '../src/upi';

describe('§12.1 UPI intent', () => {
  it('builds the intent with amount in rupees.paise, ref and INR', () => {
    expect(upiIntent({ vpa: 'ravi.k@okaxis', name: 'Ravi Kumar', amountRs: 1400, ref: 'bk_Ab12-cd' })).toBe(
      'upi://pay?pa=ravi.k@okaxis&pn=Ravi%20Kumar&am=1400.00&tr=bkAb12cd&tn=bkAb12cd&cu=INR',
    );
  });
  it('encodes names and notes (Hindi, &, =, spaces)', () => {
    const s = upiIntent({ vpa: 'farms@ybl', name: 'अन्वद्य & Co', amountRs: 5, ref: 'sp1', note: 'Drip = 2 acres' })!;
    expect(s).toContain(`pn=${encodeURIComponent('अन्वद्य & Co')}`);
    expect(s).toContain('tn=Drip%20%3D%202%20acres');
    expect(new URLSearchParams(s.split('?')[1]).get('pn')).toBe('अन्वद्य & Co');
    expect(s.match(/&/g)!.length).toBe(5);
  });
  it('refuses a bad UPI ID, amount or empty ref', () => {
    expect(upiIntent({ vpa: 'not-an-id', name: 'x', amountRs: 10, ref: 'a1' })).toBeNull();
    expect(upiIntent({ vpa: 'ab@ybl', name: 'x', amountRs: 0, ref: 'a1' })).toBeNull();
    expect(upiIntent({ vpa: 'ab@ybl', name: 'x', amountRs: 10.5, ref: 'a1' })).toBeNull();
    expect(upiIntent({ vpa: 'ab@ybl', name: 'x', amountRs: 10, ref: '--' })).toBeNull();
  });
  it('caps ref at 35 and falls back to the UPI ID for a blank name', () => {
    const s = upiIntent({ vpa: 'ab@ybl', name: ' ', amountRs: 1, ref: 'x'.repeat(50) })!;
    expect(s).toContain(`tr=${'x'.repeat(35)}&`);
    expect(s).toContain('pn=ab%40ybl');
  });
  it('UPI reference: letters and digits, 6–40', () => {
    expect(upiRef.safeParse('412345678901').success).toBe(true);
    expect(upiRef.safeParse('12 34').success).toBe(false);
  });
});
