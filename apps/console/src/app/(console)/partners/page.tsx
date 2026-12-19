'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { formatINR } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiBase } from '@/lib/api';
import { listPartners, setPartnerStatus, type Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import type { BoardPartner } from '@/features/ops/ops';
import { usePaged } from '@/features/ops/usePaged';

const FILTERS = ['pending', 'active', 'suspended', 'all'] as const;
type Filter = (typeof FILTERS)[number];

/**
 * C17 Partners: verify, pause, and see skills, machines, area, rating, jobs and fees due.
 * Verify/pause go through the Worker (it sets the login's claims). Cost: ≤ 25 reads per page.
 */
export default function PartnersPage() {
  const { t } = useTranslation();
  const [filter, setFilter] = React.useState<Filter>('pending');
  const load = React.useCallback((after: Cursor) => listPartners(filter, after), [filter]);
  const board = usePaged<BoardPartner>(load);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState(false);
  const hasApi = !!apiBase();

  const change = async (p: BoardPartner, status: 'active' | 'suspended') => {
    setBusyId(p.id);
    setSaveError(false);
    try {
      await setPartnerStatus(p.id, status);
      board.patch(p.id, { status, ...(status === 'suspended' ? { available: false } : {}) });
    } catch {
      setSaveError(true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('ops.partners.title')}</CardTitle>
        <CardDescription>{t('ops.partners.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-muted">{t('ops.partners.filter')}</span>
          {FILTERS.map((f) => (
            <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} onClick={() => setFilter(f)} data-testid={`filter-${f}`}>
              {f === 'all' ? t('ops.partners.all') : t(`ops.partners.status.${f}`)}
            </Button>
          ))}
        </div>
        {!hasApi && <p className="text-xs text-todo-fg">{t('ops.partners.apiMissing')}</p>}
        {saveError && <p className="text-sm text-danger">{t('ops.saveError')}</p>}
        {!board.loading && board.items.length === 0 && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {board.items.map((p) => (
            <article key={p.id} className="space-y-1.5 rounded-md border border-border bg-surface p-3 text-sm" data-testid={`partner-${p.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">{p.name}</span>
                <Badge variant={p.status === 'active' ? 'default' : p.status === 'pending' ? 'todo' : 'danger'}>{t(`ops.partners.status.${p.status}`)}</Badge>
              </div>
              <p className="text-xs text-ink-muted">{p.phone}</p>
              <p className="text-xs">
                {t('ops.partners.skills')}: {p.skills.map((s) => t(`ops.services.${s}`)).join(', ')}
              </p>
              {p.machines?.length ? (
                <p className="text-xs">
                  {t('ops.partners.machines')}: {p.machines.join(', ')}
                </p>
              ) : null}
              {p.radiusKm ? <p className="text-xs">{t('ops.partners.area', { km: p.radiusKm })}</p> : null}
              <p className="text-xs text-ink-muted">
                {t('ops.partners.jobs', { count: p.jobsDone ?? 0 })}
                {p.rating?.count ? ` · ${t('ops.partners.rating', { value: p.rating.avg.toFixed(1) })}` : ''} · {t('ops.partners.feesDue', { amount: formatINR(p.feesDueRs ?? 0) })} · {p.available ? t('ops.partners.available') : t('ops.partners.away')}
              </p>
              <div className="flex gap-2">
                {p.status !== 'active' && (
                  <Button size="sm" disabled={!hasApi || busyId === p.id} onClick={() => void change(p, 'active')} data-testid={`verify-${p.id}`}>
                    {p.status === 'suspended' ? t('ops.partners.resume') : t('ops.partners.verify')}
                  </Button>
                )}
                {p.status === 'active' && (
                  <Button size="sm" variant="outline" disabled={!hasApi || busyId === p.id} onClick={() => void change(p, 'suspended')} data-testid={`suspend-${p.id}`}>
                    {t('ops.partners.suspend')}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
        <BoardStatus isDemo={board.isDemo} loading={board.loading} error={board.error} hasMore={!!board.next} onRetry={() => void board.reload()} onMore={() => void board.more()} />
      </CardContent>
    </Card>
  );
}
