'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { groupIndian } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import { usePaged } from '@/features/ops/usePaged';
import { listFeesDue, listOrders } from '@/features/marketOps/api';
import { dueBySeller, isStuck, ORDER_FILTERS, type BoardLedger, type BoardOrder, type OrderFilter } from '@/features/marketOps/marketOps';

/**
 * K4 Marketplace (§14): orders by status with stuck ones flagged (≤ 25 reads a page), and seller
 * fees due (≤ 100 ledger reads, only when that tab opens). Read only: order moves stay with the
 * buyer, the seller and the Worker; fees are settled with the partner ledger.
 */
export default function MarketplacePage() {
  const { t } = useTranslation();
  const [tab, setTab] = React.useState<'orders' | 'fees'>('orders');
  const [status, setStatus] = React.useState<OrderFilter>('placed');
  const load = React.useCallback((after: Cursor) => listOrders(status, after), [status]);
  const board = usePaged<BoardOrder>(load);
  const [fees, setFees] = React.useState<BoardLedger[] | null>(null);
  const now = new Date();

  React.useEffect(() => {
    if (tab === 'fees' && fees === null) void listFeesDue().then(setFees, () => setFees([]));
  }, [tab, fees]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('marketOps.title')}</CardTitle>
        <CardDescription>{t('marketOps.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={tab === 'orders' ? 'default' : 'outline'} onClick={() => setTab('orders')} data-testid="market-tab-orders">
            {t('marketOps.orders')}
          </Button>
          <Button size="sm" variant={tab === 'fees' ? 'default' : 'outline'} onClick={() => setTab('fees')} data-testid="market-tab-fees">
            {t('marketOps.fees')}
          </Button>
        </div>
        {tab === 'orders' ? (
          <>
            <div className="flex flex-wrap gap-2">
              {ORDER_FILTERS.map((s) => (
                <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} onClick={() => setStatus(s)} data-testid={`market-status-${s}`}>
                  {t(`marketOps.status.${s}`)}
                </Button>
              ))}
            </div>
            <table className="w-full text-sm">
              <thead className="text-left text-ink-muted">
                <tr>
                  <th className="py-1">{t('marketOps.order')}</th>
                  <th>{t('marketOps.items')}</th>
                  <th>{t('marketOps.ring')}</th>
                  <th>{t('marketOps.total')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {board.items.map((o) => (
                  <tr key={o.id} className="border-t border-border" data-testid={`market-order-${o.id}`}>
                    <td className="py-1 font-mono text-xs">{o.id}</td>
                    <td>{o.items.map((i) => `${i.itemKey} × ${i.qty}`).join(', ')}</td>
                    <td>{o.round}</td>
                    <td>{o.totalRs !== undefined ? `₹${groupIndian(o.totalRs)}` : '—'}</td>
                    <td>{isStuck(o, now) ? <Badge variant="danger">{t('marketOps.stuck')}</Badge> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <BoardStatus isDemo={board.isDemo} loading={board.loading} error={board.error} hasMore={!!board.next} onRetry={board.reload} onMore={board.more} />
          </>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-ink-muted">
              <tr>
                <th className="py-1">{t('marketOps.party')}</th>
                <th>{t('marketOps.entries')}</th>
                <th>{t('marketOps.feeDue')}</th>
              </tr>
            </thead>
            <tbody>
              {(fees === null ? [] : dueBySeller(fees)).map((r) => (
                <tr key={r.partyId} className="border-t border-border" data-testid={`market-due-${r.partyId}`}>
                  <td className="py-1">
                    <span className="font-mono text-xs">{r.partyId}</span> · {t(`marketOps.kind.${r.partyKind}`)}
                  </td>
                  <td>{r.count}</td>
                  <td>₹{groupIndian(r.feeRs)}</td>
                </tr>
              ))}
              {fees !== null && dueBySeller(fees).length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-2 text-ink-muted">
                    {t('marketOps.noFees')}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
