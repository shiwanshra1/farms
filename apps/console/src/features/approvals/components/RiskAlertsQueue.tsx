'use client';

import type { I18nText } from '@anvaddya/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Pencil, XCircle } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { approveRiskEvent, listRiskEventsQueue, markRiskEventFalseAlarm } from '../riskApi';
import type { RiskQueueItem } from '../riskStore';

export function RiskAlertsQueue() {
  const { t, i18n } = useTranslation();
  const { access, selectedZone, searchQuery } = useConsole();
  const queryClient = useQueryClient();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const [statusFilter, setStatusFilter] = React.useState('draft');
  const [autoSend, setAutoSend] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [titleEn, setTitleEn] = React.useState('');
  const [titleHi, setTitleHi] = React.useState('');
  const [stepsEn, setStepsEn] = React.useState('');
  const [stepsHi, setStepsHi] = React.useState('');
  const [flashMsg, setFlashMsg] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const query = useQuery({
    queryKey: ['riskEvents', statusFilter, selectedZone, searchQuery],
    queryFn: () =>
      listRiskEventsQueue({
        status: statusFilter,
        zoneId: selectedZone,
        search: searchQuery,
      }),
  });

  const approverUid = access.status === 'authorized' ? access.uid : 'staff_preview';

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['riskEvents'] });
  };

  const startEdit = (item: RiskQueueItem) => {
    setEditingId(item.id);
    setTitleEn(item.event.draft.title.en);
    setTitleHi(item.event.draft.title.hi);
    setStepsEn(item.event.draft.steps.map((s) => s.en).join('\n'));
    setStepsHi(item.event.draft.steps.map((s) => s.hi).join('\n'));
  };

  const handleApprove = async (item: RiskQueueItem, edited: boolean) => {
    setBusyId(item.id);
    try {
      let draftPayload: { title: I18nText; steps: I18nText[] } | undefined;
      if (edited) {
        const enLines = stepsEn
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const hiLines = stepsHi
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        const maxLen = Math.max(enLines.length, hiLines.length, 1);
        const steps: I18nText[] = Array.from({ length: maxLen }, (_, idx) => ({
          en: enLines[idx] ?? hiLines[idx] ?? '',
          hi: hiLines[idx] ?? enLines[idx] ?? '',
        }));
        draftPayload = {
          title: {
            en: titleEn.trim() || item.event.draft.title.en,
            hi: titleHi.trim() || item.event.draft.title.hi,
          },
          steps,
        };
      }
      await approveRiskEvent({ id: item.id, approverUid, draft: draftPayload });
      setEditingId(null);
      setFlashMsg(t('approvals.riskApprovedDone'));
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleFalseAlarm = async (item: RiskQueueItem) => {
    setBusyId(item.id);
    try {
      await markRiskEventFalseAlarm({ id: item.id, approverUid });
      setFlashMsg(t('approvals.riskFalseAlarmDone'));
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const items = query.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <label className="flex items-center gap-2 text-xs font-medium text-ink-muted">
          <span>{t('approvals.statusFilterLabel')}</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-surface px-2 text-sm text-ink"
          >
            <option value="draft">{t('approvals.statusDraft')}</option>
            <option value="approved">{t('approvals.statusApproved')}</option>
            <option value="false_alarm">{t('approvals.riskStatusFalseAlarm')}</option>
            <option value="all">{t('approvals.statusAll')}</option>
          </select>
        </label>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-ink">
            <input
              type="checkbox"
              checked={autoSend}
              onChange={(e) => setAutoSend(e.target.checked)}
            />
            <span>{t('approvals.riskAutoSendLabel')}</span>
          </label>
          <span className="text-xs text-ink-muted">{t('approvals.autoSendOffHint')}</span>
        </div>
      </div>

      {query.data?.isDemo && (
        <div className="flex items-center gap-2 rounded-md border border-turmeric-300 bg-todo-soft px-3 py-2 text-xs text-todo-fg">
          <Badge variant="todo">Demo</Badge>
          <span>{t('farmers.demoBanner')}</span>
        </div>
      )}

      {flashMsg && (
        <div className="rounded-md border border-leaf-200 bg-primary-soft px-3 py-2 text-xs text-primary">
          {flashMsg}
        </div>
      )}

      {query.isLoading ? (
        <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>
      ) : items.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('approvals.riskEmptyTitle')}</CardTitle>
            <CardDescription>{t('approvals.riskEmptyBody')}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const ev = item.event;
            const isEditing = editingId === item.id;
            const severityVariant =
              ev.severity === 3 ? 'danger' : ev.severity === 2 ? 'todo' : 'weather';
            const severityLabel =
              ev.severity === 3
                ? t('approvals.riskSeverity3')
                : ev.severity === 2
                  ? t('approvals.riskSeverity2')
                  : t('approvals.riskSeverity1');

            return (
              <Card key={item.id}>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-weather" />
                      <CardTitle>{ev.draft.title[lang]}</CardTitle>
                      <Badge variant={severityVariant}>{severityLabel}</Badge>
                      <Badge variant="outline">{ev.threat}</Badge>
                      <Badge
                        variant={
                          ev.status === 'approved'
                            ? 'default'
                            : ev.status === 'false_alarm'
                              ? 'secondary'
                              : 'todo'
                        }
                      >
                        {ev.status}
                      </Badge>
                    </div>
                    <CardDescription className="mt-1">
                      {t('approvals.riskWindowLabel')}: {ev.from} → {ev.to} ·{' '}
                      {t('approvals.riskCellsLabel')}: {ev.cells.join(', ')} ·{' '}
                      {t('approvals.riskAffectedLabel', { count: ev.affectedFarmerIds.length })}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {isEditing ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="space-y-1 text-xs font-medium text-ink-muted">
                        <span>{t('approvals.riskTitleEn')}</span>
                        <Input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
                      </label>
                      <label className="space-y-1 text-xs font-medium text-ink-muted">
                        <span>{t('approvals.riskTitleHi')}</span>
                        <Input value={titleHi} onChange={(e) => setTitleHi(e.target.value)} />
                      </label>
                      <label className="space-y-1 text-xs font-medium text-ink-muted">
                        <span>{t('approvals.riskStepsEn')}</span>
                        <textarea
                          rows={3}
                          value={stepsEn}
                          onChange={(e) => setStepsEn(e.target.value)}
                          className="w-full rounded-md border border-input bg-surface p-2 text-xs text-ink"
                        />
                      </label>
                      <label className="space-y-1 text-xs font-medium text-ink-muted">
                        <span>{t('approvals.riskStepsHi')}</span>
                        <textarea
                          rows={3}
                          value={stepsHi}
                          onChange={(e) => setStepsHi(e.target.value)}
                          className="w-full rounded-md border border-input bg-surface p-2 text-xs text-ink"
                        />
                      </label>
                    </div>
                  ) : (
                    <ul className="list-disc space-y-1 pl-5 text-xs text-ink">
                      {ev.draft.steps.map((step, idx) => (
                        <li key={idx}>{step[lang]}</li>
                      ))}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {ev.affectedFarmerIds.slice(0, 6).map((fid) => (
                        <Link
                          key={fid}
                          href={`/farmers/detail?id=${encodeURIComponent(fid)}`}
                          className="rounded-md border border-border bg-surface-muted px-2 py-1 text-primary hover:underline"
                        >
                          {fid}
                        </Link>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isEditing ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busyId === item.id}
                            onClick={() => void handleApprove(item, true)}
                          >
                            <Check className="h-4 w-4" />
                            <span>{t('approvals.btnSaveApprove')}</span>
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>
                            {t('approvals.btnCancel')}
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            disabled={busyId === item.id}
                            onClick={() => void handleApprove(item, false)}
                          >
                            <Check className="h-4 w-4" />
                            <span>{t('approvals.btnApprove')}</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyId === item.id}
                            onClick={() => startEdit(item)}
                          >
                            <Pencil className="h-4 w-4" />
                            <span>{t('approvals.btnEditApprove')}</span>
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busyId === item.id}
                            onClick={() => void handleFalseAlarm(item)}
                          >
                            <XCircle className="h-4 w-4" />
                            <span>{t('approvals.riskBtnMarkFalseAlarm')}</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
