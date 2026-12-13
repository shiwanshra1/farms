import { describe, expect, it } from 'vitest';
import { fetchAgmarknet, isoFromDmy, redactApiKey, marketName, mandiTrend, median, monthMinus, parseAgmarknet, type PricePoint } from '../src/mandi';

describe('Agmarknet rows', () => {
  it('parses the current dataset (lower case, numbers)', () => {
    expect(
      parseAgmarknet({ state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia APMC', commodity: 'Wheat', variety: 'Dara', arrival_date: '12/12/2026', min_price: 2400, max_price: 2500, modal_price: 2450.4 }),
    ).toEqual({ date: '2026-12-12', state: 'Uttar Pradesh', district: 'Ballia', market: 'Ballia', commodity: 'Wheat', variety: 'Dara', min: 2400, max: 2500, modal: 2450 });
  });
  it('parses the history dataset (title case, strings) and drops bad rows', () => {
    expect(parseAgmarknet({ State: 'Uttar Pradesh', District: 'Ballia', Market: 'Ballia', Commodity: 'Wheat', Variety: 'Dara', Arrival_Date: '08/01/2007', Min_Price: '1120', Max_Price: '1200', Modal_Price: '1140' })?.modal).toBe(1140);
    expect(parseAgmarknet({ state: 'X', district: 'Y', market: 'Z', commodity: 'Wheat', arrival_date: '31/02/2026', modal_price: 1 })).toBeNull();
    expect(parseAgmarknet({ state: 'X', district: 'Y', market: 'Z', commodity: 'Wheat', arrival_date: '01/02/2026', modal_price: 0 })).toBeNull();
    expect(isoFromDmy('1/2/2026')).toBeNull();
  });
  it('keeps one name per market across the 2025 "APMC" renaming', () => {
    expect(['Ballia APMC', 'Ballia', 'APMC Nagpur', ' Rasda  APMC '].map(marketName)).toEqual(['Ballia', 'Ballia', 'Nagpur', 'Rasda']);
  });
});

describe('trend', () => {
  it('median and month arithmetic', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(3); // rounded
    expect(median([])).toBeNull();
    expect(monthMinus('2026-12-13', 12)).toBe('2025-12');
    expect(monthMinus('2026-02-01', 3)).toBe('2025-11');
    expect(monthMinus('2026-12-13', 36)).toBe('2023-12');
  });

  it('36 monthly medians, the same-month range over 3 years, and the recent direction', () => {
    const today = '2026-12-13';
    const pts: PricePoint[] = [];
    // One price on the 5th and 20th of every month from Jan 2023: 2000 + 10 per month.
    for (let i = 0; i < 48; i++) {
      const month = `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
      if (month > '2026-11') break;
      for (const day of ['05', '20']) pts.push({ date: `${month}-${day}`, modal: 2000 + 10 * i });
    }
    // Rising in the last 4 weeks: 2400 then 2600.
    pts.push({ date: '2026-11-20', modal: 2400 }, { date: '2026-11-25', modal: 2400 }, { date: '2026-12-01', modal: 2600 }, { date: '2026-12-10', modal: 2600 });
    const t = mandiTrend(pts, today);
    expect(t.series.length).toBe(36);
    expect(t.series[0]!.month).toBe('2024-01');
    expect(t.series.at(-1)!.month).toBe('2026-12');
    // Decembers: 2023 → 2110, 2024 → 2230, 2025 → 2350.
    expect(t.expected).toEqual({ month: '2026-12', median: 2230, low: 2110, high: 2350, years: 3 });
    expect(t.direction).toBe('up');
    expect(t.changePct).toBeCloseTo(8.3, 1);
  });

  it('nothing to say without data', () => {
    expect(mandiTrend([], '2026-12-13')).toEqual({ series: [], expected: null, direction: null, changePct: null });
    const flat = mandiTrend([{ date: '2026-11-20', modal: 2000 }, { date: '2026-12-10', modal: 2030 }], '2026-12-13');
    expect(flat.direction).toBe('flat');
    expect(flat.expected).toBeNull();
  });
});

describe('D0 data.gov.in key never leaks', () => {
  const KEY = '579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b';
  it('redactApiKey hides api-key= values and the raw key', () => {
    const s = redactApiKey(`GET https://api.data.gov.in/resource/x?api-key=${KEY}&format=json failed; key ${KEY}`, KEY);
    expect(s).not.toContain(KEY);
    expect(s).toContain('api-key=[redacted]&format=json');
  });
  it('a network error quoting the URL is thrown without the key', async () => {
    const boom = (async (url: string) => {
      throw new TypeError(`fetch failed for ${url}`);
    }) as unknown as typeof fetch;
    const err = await fetchAgmarknet(KEY, { resource: 'r1', filters: {} }, boom).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(KEY);
    expect((err as Error).message).toContain('[redacted]');
  });
});
