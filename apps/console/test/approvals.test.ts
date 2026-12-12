import { describe, expect, it } from 'vitest';
import {
  demoApproveRecommendation,
  demoListRecommendations,
  demoRejectRecommendation,
  validateMixShares,
} from '../src/features/approvals/recommendationsStore';

describe('C5 recommendation approval queue', () => {
  it('validates that mix shares sum to 100%', () => {
    expect(
      validateMixShares([
        { variantId: 'v1', share: 0.7 },
        { variantId: 'v2', share: 0.3 },
      ]),
    ).toEqual({
      valid: true,
      totalPct: 100,
    });
    expect(
      validateMixShares([
        { variantId: 'v1', share: 0.5 },
        { variantId: 'v2', share: 0.3 },
      ]),
    ).toEqual({
      valid: false,
      totalPct: 80,
    });
    expect(validateMixShares([])).toEqual({ valid: false, totalPct: 0 });
  });

  it('approves with edited mix and marks push notification queued', () => {
    const pendingBefore = demoListRecommendations({ status: 'pending', zoneId: 'all', search: '' });
    expect(pendingBefore.some((r) => r.id === 'rec_draft_ballia_1')).toBe(true);

    const ok = demoApproveRecommendation({
      id: 'rec_draft_ballia_1',
      approverUid: 'admin_1',
      mix: [
        { variantId: 'wheat-up-east-rabi', share: 0.6 },
        { variantId: 'mustard-up-east-rabi', share: 0.4 },
      ],
      note: 'Good mix for Ballia plot',
    });
    expect(ok).toBe(true);

    const approved = demoListRecommendations({ status: 'approved', zoneId: 'all', search: '' });
    const updated = approved.find((r) => r.id === 'rec_draft_ballia_1');
    expect(updated?.recommendation.status).toBe('approved');
    expect(updated?.recommendation.mix[0]?.share).toBe(0.6);
    expect(updated?.pushQueued).toBe(true);
  });

  it('requires a non-empty note when rejecting a recommendation', () => {
    expect(
      demoRejectRecommendation({ id: 'rec_draft_karnal_1', approverUid: 'admin_1', note: '   ' }),
    ).toBe(false);

    expect(
      demoRejectRecommendation({
        id: 'rec_draft_karnal_1',
        approverUid: 'admin_1',
        note: 'Verify borewell water depth first',
      }),
    ).toBe(true);

    const rejected = demoListRecommendations({ status: 'rejected', zoneId: 'all', search: '' });
    expect(rejected.find((r) => r.id === 'rec_draft_karnal_1')?.recommendation.note).toBe(
      'Verify borewell water depth first',
    );
  });
});
