import { FARMER_REASONS } from '@anvaddya/shared';
import { en } from '../en';
import { hi } from '../hi';
import { mr } from '../mr';

/** Every reason the plan engine can send (B15) has a sentence in each app language. */
describe('plan reasons', () => {
  it.each([
    ['en', en],
    ['hi', hi],
    ['mr', mr],
  ] as const)('%s has plan.reason_* for every FARMER_REASONS key', (_lang, pack) => {
    const plan = (pack as unknown as { plan: Record<string, string> }).plan;
    const missing = FARMER_REASONS.filter(
      (k) => typeof plan[`reason_${k}`] !== 'string' || !plan[`reason_${k}`],
    );
    expect(missing).toEqual([]);
  });
});
