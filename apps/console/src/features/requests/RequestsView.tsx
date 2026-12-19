'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { updateServiceRequestStatus } from '@/features/farmers/api';
import type { ServiceRequestStatus } from '@/features/farmers/types';
import { INBOX_LIMIT, listInbox } from '@/features/requests/api';
import { REQUEST_GROUPS, filterRequests, openCounts, type InboxRequest, type RequestGroup, type StatusFilter } from '@/features/requests/filter';
import { RequestCard } from '@/features/requests/RequestCard';

const GROUP_KEY: Record<RequestGroup, string> = { all: 'groupAll', land: 'groupLand', services: 'groupServices', support: 'groupSupport', schemes: 'groupSchemes', insurance: 'groupInsurance', privacy: 'groupPrivacy' };

/**
 * C11: the service-request inbox. ≤ 50 reads per page view; 1 write per status change. K4: the
 * support inbox (C04) and the schemes and insurance desks (C21, C22) open it on their group.
 */
export function RequestsView({ initialGroup = 'all', titleKey = 'requests.title', bodyKey = 'requests.body' }: { initialGroup?: RequestGroup; titleKey?: string; bodyKey?: string }) {
  const { t } = useTranslation();
  const { access } = useConsole();
  const [items, setItems] = React.useState<InboxRequest[]>([]);
  const [isDemo, setIsDemo] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [group, setGroup] = React.useState<RequestGroup>(initialGroup);
  const [status, setStatus] = React.useState<StatusFilter>('open');

  const load = React.useCallback(async () => {
    if (access.status !== 'authorized') return;
    setLoading(true);
    setError(false);
    try {
      const res = await listInbox(access);
      setItems(res.items);
      setIsDemo(res.isDemo);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [access]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const onStatus = async (r: InboxRequest, next: ServiceRequestStatus) => {
    setBusyId(r.id);
    try {
      await updateServiceRequestStatus(r.farmerId, r.id, next);
      setItems((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: next } : x)));
    } finally {
      setBusyId(null);
    }
  };

  const counts = openCounts(items);
  const shown = filterRequests(items, group, status);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(titleKey)}</CardTitle>
        <CardDescription>{t(bodyKey)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isDemo && <p className="text-xs text-todo-fg">{t('requests.demo')}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {REQUEST_GROUPS.map((g) => (
            <Button key={g} size="sm" variant={group === g ? 'default' : 'outline'} onClick={() => setGroup(g)} data-testid={`group-${g}`}>
              {t(`requests.${GROUP_KEY[g]}`)} ({counts[g]})
            </Button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-sm text-ink-muted">
            {t('requests.statusLabel')}
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
              className="h-9 rounded-md border border-input bg-surface px-2 text-sm text-ink"
            >
              <option value="open">{t('requests.statusOpen')}</option>
              <option value="all">{t('requests.statusAll')}</option>
              {(['sent', 'in_progress', 'done', 'closed'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`requestStatus.${s}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {loading ? (
          <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>
        ) : error ? (
          <div className="flex items-center gap-3 text-sm text-danger">
            {t('requests.loadError')}
            <Button size="sm" variant="outline" onClick={() => void load()}>
              {t('requests.retry')}
            </Button>
          </div>
        ) : shown.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('requests.empty')}</p>
        ) : (
          shown.map((r) => <RequestCard key={r.id} r={r} busy={busyId === r.id} onStatus={(x, s) => void onStatus(x, s)} />)
        )}
        {items.length >= INBOX_LIMIT && <p className="text-xs text-ink-muted">{t('requests.limitNote', { count: INBOX_LIMIT })}</p>}
      </CardContent>
    </Card>
  );
}

