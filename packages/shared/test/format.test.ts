import { describe, expect, it } from 'vitest';
import { formatArea, formatINR, groupIndian, maskPhone, toE164India } from '../src';

describe('₹ formatting', () => {
  it('groups rupees the Indian way', () => {
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR(12345678)).toBe('₹1,23,45,678');
    expect(formatINR(999)).toBe('₹999');
    expect(formatINR(1000)).toBe('₹1,000');
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(-25000)).toBe('-₹25,000');
    expect(groupIndian(100000000)).toBe('10,00,00,000');
  });
});

describe('other formatting', () => {
  it('shows local unit with acre beside it', () => {
    expect(formatArea(1.6, { value: 2.56, label: 'bigha' })).toBe('2.6 bigha (1.6 acre)');
    expect(formatArea(2)).toBe('2 acre');
  });
  it('normalises Indian phones', () => {
    expect(toE164India('098765 43210')).toBe('+919876543210');
    expect(toE164India('+91 98765-43210')).toBe('+919876543210');
    expect(toE164India('12345')).toBeNull();
    expect(toE164India('5876543210')).toBeNull();
  });
  it('masks phones', () => {
    expect(maskPhone('+919876543210')).toBe('+91******3210');
  });
});
