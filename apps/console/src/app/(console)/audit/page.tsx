'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import type { AuditRow } from '@anvaddya/shared';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiBase } from '@/lib/api';
import { canOpenPage } from '@/lib/navigation';
import { listAudit } from '@/features/privacyOps/api';

/**
 * C25 Settings and audit log (K2): who changed what, newest first, 50 a page from D1 (ids, roles
 * and counts only). Admin only. Cost: 1 Worker call (1 D1 read) per page; no Firestore reads.
 */
export default function AuditPage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const allowed = access.status === 'authorized' && canOpenPage(access.role, 'audit');
  const [rows, setRows] = React.useState<AuditRow[]>([]);
  const [next, setNext] = React.useState<string | null>(null);
  const [action, setAction] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(false);
  const hasApi = !!apiBase();

  const load = React.useCallback(
    async (before: string | null) => {
      setLoading(true);
      setError(false);
      try {
        const page = await listAudit(before, action);
        setRows((prev) => (before ? [...prev, ...page.rows] : page.rows));
        setNext(page.next);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [action],
  );

  React.useEffect(() => {
    if (allowed && hasApi) void load(null);
    // Reload only when access changes; the filter applies on Search.
  }, [allowed, hasApi]);

  if (!allowed) return <p className="text-sm text-ink-muted" data-testid="audit-denied">{t('auditPage.adminOnly')}</p>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('auditPage.title')}</CardTitle>
        <CardDescription>{t('auditPage.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!hasApi && <p className="text-xs text-todo-fg">{t('privacy.noApi')}</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-ink-muted">
            {t('auditPage.filter')}
            <input className="mt-1 block rounded-md border border-border bg-surface px-2 py-1 text-sm text-ink" maxLength={40} value={action} onChange={(e) => setAction(e.target.value.toLowerCase())} placeholder="privacy_" data-testid="audit-action" />
          </label>
          <Button size="sm" disabled={!hasApi || loading} onClick={() => void load(null)} data-testid="audit-search">
            {t('auditPage.search')}
          </Button>
        </div>
        {error && <p className="text-sm text-danger">{t('auditPage.failed')}</p>}
        {!loading && rows.length === 0 && !error && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-ink-muted">
              <tr>
                <th className="py-1 pr-3">{t('auditPage.at')}</th>
                <th className="py-1 pr-3">{t('auditPage.action')}</th>
                <th className="py-1 pr-3">{t('auditPage.target')}</th>
                <th className="py-1 pr-3">{t('auditPage.actor')}</th>
                <th className="py-1">{t('auditPage.meta')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border align-top" data-testid={`audit-${r.id}`}>
                  <td className="py-1 pr-3 whitespace-nowrap">{new Date(r.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                  <td className="py-1 pr-3 font-medium text-ink">{r.action}</td>
                  <td className="py-1 pr-3 break-all">{r.target}</td>
                  <td className="py-1 pr-3 break-all">{r.actorUid}</td>
                  <td className="py-1 break-all text-ink-muted">{Object.keys(r.meta).length ? JSON.stringify(r.meta) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {next && (
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void load(next)} data-testid="audit-more">
            {t('auditPage.more')}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
