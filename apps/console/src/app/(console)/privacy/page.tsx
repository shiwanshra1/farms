'use client';

import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { DATA_REQUEST_TYPES, todayIST } from '@anvaddya/shared';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiBase } from '@/lib/api';
import type { Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import { usePaged } from '@/features/ops/usePaged';
import { PrivacyCard } from '@/features/farmers/components/PrivacyCard';
import { closeDataRequest, listDataRequests, logDataRequest } from '@/features/privacyOps/api';
import { dueState, type BoardDataRequest, type RequestType } from '@/features/privacyOps/privacyOps';

const FILTERS = ['open', 'done', 'closed'] as const;
type Filter = (typeof FILTERS)[number];

/**
 * C23 Privacy operations (K2): rights requests by due date. Approvers close them with an outcome or
 * log one received by phone; admins export or delete the farmer's data from the same row. Every
 * write adds an audit row. Cost: ≤ 25 reads per page; 1 write + 1 audit row per action.
 */
export default function PrivacyOpsPage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const isAdmin = access.status === 'authorized' && access.role === 'admin';
  const [filter, setFilter] = React.useState<Filter>('open');
  const load = React.useCallback((after: Cursor) => listDataRequests(filter, after), [filter]);
  const board = usePaged<BoardDataRequest>(load);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [outcomes, setOutcomes] = React.useState<Record<string, string>>({});
  const [openFarmer, setOpenFarmer] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState(false);
  const [newFarmer, setNewFarmer] = React.useState('');
  const [newType, setNewType] = React.useState<RequestType>('grievance');
  const [logged, setLogged] = React.useState<'ok' | 'bad' | null>(null);
  const hasApi = !!apiBase();
  const today = todayIST();

  const close = async (r: BoardDataRequest, status: 'done' | 'closed') => {
    setBusyId(r.id);
    setSaveError(false);
    try {
      await closeDataRequest(r.id, status, outcomes[r.id] ?? '');
      board.patch(r.id, { status, ...(outcomes[r.id]?.trim() ? { outcome: outcomes[r.id]!.trim() } : {}) });
    } catch {
      setSaveError(true);
    } finally {
      setBusyId(null);
    }
  };

  const log = async () => {
    setLogged(null);
    setSaveError(false);
    try {
      const id = await logDataRequest(newFarmer, newType);
      setLogged(id ? 'ok' : 'bad');
      if (id) {
        setNewFarmer('');
        if (filter === 'open') void board.reload();
      }
    } catch {
      setSaveError(true);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('privacyOps.title')}</CardTitle>
        <CardDescription>{t('privacyOps.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <section className="flex flex-wrap items-end gap-2 rounded-md border border-border p-3" data-testid="log-request">
          <label className="text-xs text-ink-muted">
            {t('privacyOps.farmerId')}
            <input className="mt-1 block rounded-md border border-border bg-surface px-2 py-1 text-sm text-ink" maxLength={64} value={newFarmer} onChange={(e) => setNewFarmer(e.target.value)} data-testid="log-farmer" />
          </label>
          <label className="text-xs text-ink-muted">
            {t('privacyOps.type')}
            <select className="mt-1 block rounded-md border border-border bg-surface px-2 py-1 text-sm text-ink" value={newType} onChange={(e) => setNewType(e.target.value as RequestType)} data-testid="log-type">
              {DATA_REQUEST_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t(`privacyOps.types.${ty}`)}
                </option>
              ))}
            </select>
          </label>
          <Button size="sm" disabled={!newFarmer.trim()} onClick={() => void log()} data-testid="log-save">
            {t('privacyOps.log')}
          </Button>
          {logged === 'ok' && <span className="text-xs text-ink-muted">{t('privacyOps.logged')}</span>}
          {logged === 'bad' && <span className="text-xs text-danger">{t('privacyOps.badFarmer')}</span>}
        </section>

        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} onClick={() => setFilter(f)} data-testid={`filter-${f}`}>
              {t(`privacyOps.status.${f}`)}
            </Button>
          ))}
        </div>
        {!hasApi && <p className="text-xs text-todo-fg">{t('privacy.noApi')}</p>}
        {saveError && <p className="text-sm text-danger">{t('ops.saveError')}</p>}
        {!board.loading && board.items.length === 0 && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
        <div className="space-y-3">
          {board.items.map((r) => {
            const due = dueState(r.dueAt, today);
            return (
              <article key={r.id} className="space-y-2 rounded-md border border-border bg-surface p-3 text-sm" data-testid={`dr-${r.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    {t(`privacyOps.types.${r.type}`)} ·{' '}
                    <Link className="underline" href={`/farmers/${encodeURIComponent(r.farmerId)}`}>
                      {r.farmerId}
                    </Link>
                  </span>
                  {r.status === 'open' ? (
                    <Badge variant={due.late ? 'danger' : 'todo'}>{due.late ? t('privacyOps.late', { count: due.days, date: r.dueAt }) : t('privacyOps.dueIn', { count: due.days, date: r.dueAt })}</Badge>
                  ) : (
                    <Badge variant="default">{t(`privacyOps.status.${r.status}`)}</Badge>
                  )}
                </div>
                {r.outcome ? <p className="text-xs text-ink-muted">{r.outcome}</p> : null}
                {r.status === 'open' && (
                  <>
                    <label className="block text-xs text-ink-muted">
                      {t('privacyOps.outcome')}
                      <input
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-ink"
                        maxLength={500}
                        value={outcomes[r.id] ?? ''}
                        onChange={(e) => setOutcomes((o) => ({ ...o, [r.id]: e.target.value }))}
                        data-testid={`outcome-${r.id}`}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={busyId === r.id} onClick={() => void close(r, 'done')} data-testid={`done-${r.id}`}>
                        {t('privacyOps.markDone')}
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => void close(r, 'closed')} data-testid={`close-${r.id}`}>
                        {t('privacyOps.close')}
                      </Button>
                      {isAdmin && (
                        <Button size="sm" variant="outline" onClick={() => setOpenFarmer(openFarmer === r.id ? null : r.id)} data-testid={`tools-${r.id}`}>
                          {t('privacyOps.dataTools')}
                        </Button>
                      )}
                    </div>
                    {isAdmin && openFarmer === r.id && <PrivacyCard farmerId={r.farmerId} />}
                  </>
                )}
              </article>
            );
          })}
        </div>
        <BoardStatus isDemo={board.isDemo} loading={board.loading} error={board.error} hasMore={!!board.next} onRetry={() => void board.reload()} onMore={() => void board.more()} />
      </CardContent>
    </Card>
  );
}
