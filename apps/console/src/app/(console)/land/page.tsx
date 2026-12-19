'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { formatINR, type LandListing } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiBase } from '@/lib/api';
import { listLand, verifyLand, type BoardLand, type Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import { usePaged } from '@/features/ops/usePaged';

const FILTERS = ['pending_verification', 'verified', 'rejected'] as const satisfies readonly LandListing['status'][];
type Filter = (typeof FILTERS)[number];

/**
 * B19 Land listings (§11.1 step 4): staff check the land record against the owner name, then
 * Verify (public, by village, through the Worker) or Reject with a note. Cost: ≤ 25 reads per page.
 */
export default function LandPage() {
  const { t } = useTranslation();
  const [filter, setFilter] = React.useState<Filter>('pending_verification');
  const load = React.useCallback((after: Cursor) => listLand(filter, after), [filter]);
  const board = usePaged<BoardLand>(load);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const [saveError, setSaveError] = React.useState(false);
  const hasApi = !!apiBase();

  const decide = async (l: BoardLand, status: 'verified' | 'rejected') => {
    setBusyId(l.id);
    setSaveError(false);
    try {
      await verifyLand(l.id, status, notes[l.id]);
      board.patch(l.id, { status, ...(notes[l.id]?.trim() ? { verifyNote: notes[l.id]!.trim() } : {}) });
    } catch {
      setSaveError(true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('ops.land.title')}</CardTitle>
        <CardDescription>{t('ops.land.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-muted">{t('ops.land.filter')}</span>
          {FILTERS.map((f) => (
            <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} onClick={() => setFilter(f)} data-testid={`filter-${f}`}>
              {t(`ops.land.status.${f}`)}
            </Button>
          ))}
        </div>
        {!hasApi && <p className="text-xs text-todo-fg">{t('ops.land.apiMissing')}</p>}
        {saveError && <p className="text-sm text-danger">{t('ops.saveError')}</p>}
        {!board.loading && board.items.length === 0 && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {board.items.map((l) => (
            <article key={l.id} className="space-y-1.5 rounded-md border border-border bg-surface p-3 text-sm" data-testid={`land-${l.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">
                  {t(`ops.land.kind.${l.kind}`)} · {t('ops.land.acres', { acres: l.areaAcres })}
                </span>
                <Badge variant={l.status === 'verified' ? 'default' : l.status === 'pending_verification' ? 'todo' : 'danger'}>{t(`ops.land.status.${l.status}`)}</Badge>
              </div>
              <p className="text-xs">{t('ops.land.place', { village: l.villageName, district: l.districtId })}</p>
              <p className="text-xs">{t(`ops.land.unit.${l.priceUnit}`, { price: formatINR(l.priceRs) })}</p>
              <p className="text-xs">{t('ops.land.owner', { name: l.ownerNameOnRecord, declaration: t(`ops.land.declaration.${l.ownerDeclaration}`) })}</p>
              <p className="text-xs text-ink-muted">{l.landRecordNo ? t('ops.land.record', { no: l.landRecordNo }) : t('ops.land.noRecord')}</p>
              {l.verifyNote ? <p className="text-xs text-ink-muted">{l.verifyNote}</p> : null}
              {l.status === 'pending_verification' && (
                <>
                  <label className="block text-xs text-ink-muted">
                    {t('ops.land.note')}
                    <input
                      className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-ink"
                      maxLength={300}
                      value={notes[l.id] ?? ''}
                      onChange={(e) => setNotes((n) => ({ ...n, [l.id]: e.target.value }))}
                      data-testid={`note-${l.id}`}
                    />
                  </label>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!hasApi || busyId === l.id} onClick={() => void decide(l, 'verified')} data-testid={`verify-${l.id}`}>
                      {t('ops.land.verify')}
                    </Button>
                    <Button size="sm" variant="outline" disabled={!hasApi || busyId === l.id} onClick={() => void decide(l, 'rejected')} data-testid={`reject-${l.id}`}>
                      {t('ops.land.reject')}
                    </Button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
        <BoardStatus isDemo={board.isDemo} loading={board.loading} error={board.error} hasMore={!!board.next} onRetry={() => void board.reload()} onMore={() => void board.more()} />
      </CardContent>
    </Card>
  );
}
