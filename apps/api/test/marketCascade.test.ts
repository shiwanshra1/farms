import { describe, expect, it } from 'vitest';
import { CASCADE, LAST_ROUND, orderStep, roundEnd } from '../src/market/cascade';

const now = new Date('2026-12-19T10:00:00Z');
describe('B18 order cascade steps', () => {
  it('rings village → k1 → k2 → k4, then the team', () => {
    expect(CASCADE.ringK).toEqual([0, 1, 2, 4]);
    expect(LAST_ROUND).toBe(3);
    expect(orderStep({ status: 'placed', round: 0 }, now)).toBe('ring');
    expect(orderStep({ status: 'placed', round: 1, roundEndsAt: new Date(now.getTime() + 60_000) }, now)).toBe('wait');
    expect(orderStep({ status: 'placed', round: 2, roundEndsAt: new Date(now.getTime() - 1) }, now)).toBe('ring');
    expect(orderStep({ status: 'placed', round: 3, roundEndsAt: { seconds: now.getTime() / 1000 - 5 } }, now)).toBe('team');
  });
  it('leaves accepted, cancelled and team orders alone', () => {
    for (const status of ['accepted', 'cancelled', 'team', 'paid']) expect(orderStep({ status, round: 0 }, now)).toBe('wait');
  });
  it('a round lasts 30 minutes', () => {
    expect(roundEnd(now).getTime() - now.getTime()).toBe(30 * 60_000);
  });
});
