'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { todayIST } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CALL_LOOKUPS, loadCallList, markCalled } from '@/features/callList/api';
import type { CallRow } from '@/features/callList/callList';

/**
 * K4 Call list (§14): farmers in a live alert who have no app login (so no push) and must be
 * phoned while WhatsApp templates are off. Cost on open: 2 queries + ≤ 50 farmer reads. "Called" and
 * "No answer" add an audit row (ids only); the list itself is not stored.
 */
export default function CallListPage() {
  const { t } = useTranslation();
  const [rows, setRows] = React.useState<CallRow[] | null>(null);
  const [isDemo, setIsDemo] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [done, setDone] = React.useState<Record<string, 'reached' | 'no_answer'>>({});

  const load = React.useCallback(() => {
    setError(false);
    setRows(null);
    loadCallList(todayIST()).then(
      (r) => {
        setRows(r.rows);
        setIsDemo(r.isDemo);
      },
      () => setError(true),
    );
  }, []);
  React.useEffect(load, [load]);

  const mark = async (r: CallRow, outcome: 'reached' | 'no_answer') => {
    try {
      await markCalled(r.farmer.id, r.eventId, outcome);
      setDone((d) => ({ ...d, [`${r.eventId}:${r.farmer.id}`]: outcome }));
    } catch {
      setError(true);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('callList.title')}</CardTitle>
        <CardDescription>{t('callList.body', { max: CALL_LOOKUPS })}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isDemo && <p className="text-xs text-todo-fg">{t('callList.demo')}</p>}
        {error && (
          <p className="text-sm text-danger">
            {t('callList.error')}{' '}
            <Button size="sm" variant="outline" onClick={load}>
              {t('callList.retry')}
            </Button>
          </p>
        )}
        {rows === null && !error ? <p className="text-sm text-ink-muted">{t('callList.loading')}</p> : null}
        {rows && rows.length === 0 ? <p className="text-sm text-ink-muted" data-testid="call-empty">{t('callList.empty')}</p> : null}
        <ul className="space-y-2">
          {(rows ?? []).map((r) => {
            const key = `${r.eventId}:${r.farmer.id}`;
            return (
              <li key={key} className="rounded-md border border-border p-3" data-testid={`call-${r.farmer.id}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.farmer.name}</span>
                  <span className="text-ink-muted">{r.farmer.villageName}</span>
                  <a className="font-mono text-primary underline" href={`tel:${r.farmer.phone}`}>
                    {r.farmer.phone}
                  </a>
                  <Badge variant={r.severity >= 3 ? 'danger' : 'todo'}>
                    {t(`callList.threat.${r.threat}`, { defaultValue: r.threat })} · {r.from} → {r.to}
                  </Badge>
                  {r.farmer.language ? <Badge variant="secondary">{r.farmer.language}</Badge> : null}
                </div>
                <div className="mt-2 flex gap-2">
                  {done[key] ? (
                    <Badge variant={done[key] === 'reached' ? 'default' : 'outline'}>{t(`callList.${done[key]}`)}</Badge>
                  ) : (
                    <>
                      <Button size="sm" onClick={() => void mark(r, 'reached')} data-testid={`call-reached-${r.farmer.id}`}>
                        {t('callList.reached')}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void mark(r, 'no_answer')}>
                        {t('callList.no_answer')}
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
