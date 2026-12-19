import { describe, expect, it } from 'vitest';
import { en, hi, mr } from '@anvaddya/i18n';
import { buildBuyer, emptyBuyerForm, toForm } from '../src/features/buyersDir/buyersDir';
import { compare, flatKeys, type Pack } from '../src/features/translations/translations';
import { LATER_NAV_ITEMS, PHASE1_NAV_ITEMS } from '../src/lib/navigation';
import { consoleEn } from '../src/i18n/en';
import { consoleHi } from '../src/i18n/hi';

describe('K6 buyers directory and translations', () => {
  it('buyer form: name, phone, crop ids checked like the rules', () => {
    const place = { districtId: 'up-ballia', stateId: 'UP' };
    expect(buildBuyer(emptyBuyerForm, place)).toEqual({ ok: false, error: 'name' });
    expect(buildBuyer({ ...emptyBuyerForm, name: 'Ballia Traders', phone: '123' }, place)).toEqual({ ok: false, error: 'phone' });
    expect(buildBuyer({ ...emptyBuyerForm, name: 'B', phone: '9800000021', crops: 'Wheat!' }, place)).toEqual({ ok: false, error: 'crops' });
    const r = buildBuyer({ ...emptyBuyerForm, name: ' Ballia Traders ', phone: '9800000021', crops: 'Wheat, paddy, wheat', kind: 'fpo', verified: true }, place);
    expect(r).toEqual({ ok: true, doc: { name: 'Ballia Traders', kind: 'fpo', cropIds: ['wheat', 'paddy'], districtId: 'up-ballia', stateId: 'UP', phone: '+919800000021', whatsapp: false, verified: true } });
    if (r.ok) expect(toForm({ ...r.doc, id: 'b1' }).phone).toBe('9800000021');
  });

  it('translation report: missing, extra and untranslated keys', () => {
    const base: Pack = { a: 'Hello', b: { c: 'World', d: 'OK' } };
    expect(flatKeys(base)).toEqual(['a', 'b.c', 'b.d']);
    const r = compare('hi', base, { a: 'नमस्ते', b: { c: 'World', e: 'x' } });
    expect(r.missing).toEqual(['b.d']);
    expect(r.extra).toEqual(['b.e']);
    expect(r.same).toEqual(['b.c']);
    expect(compare('hi', en as Pack, hi as Pack).missing).toEqual([]);
    expect(compare('mr', en as Pack, mr as Pack).missing).toEqual([]);
    expect(compare('hi', consoleEn as Pack, consoleHi as Pack).missing).toEqual([]);
  });

  it('nav and strings', () => {
    expect(PHASE1_NAV_ITEMS.some((i) => i.id === 'buyers' && i.screenId === 'C20')).toBe(true);
    expect(PHASE1_NAV_ITEMS.some((i) => i.id === 'translations' && i.screenId === 'C24')).toBe(true);
    expect(LATER_NAV_ITEMS.some((i) => ['mandi-buyers', 'translations'].includes(i.slug))).toBe(false);
    expect(consoleHi.buyersDir.kind.cold_store).toBeTruthy();
    expect(consoleHi.translationsPage.missing).toBeTruthy();
  });
});
