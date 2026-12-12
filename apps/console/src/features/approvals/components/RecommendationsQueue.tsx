'use client';

import { crops, districts } from '@anvaddya/content';
import { formatINR } from '@anvaddya/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, X } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  approveRecommendation,
  listRecommendationsQueue,
  rejectRecommendation,
} from '../recommendationsApi';
import { validateMixShares } from '../recommendationsStore';
import type { RecommendationMixItem, RecommendationQueueItem } from '../types';

export function RecommendationsQueue() {
  const { t, i18n } = useTranslation();
  const { access, selectedZone, searchQuery } = useConsole();
  const queryClient = useQueryClient();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const [statusFilter, setStatusFilter] = React.useState('pending');
  const [autoSend, setAutoSend] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draftMix, setDraftMix] = React.useState<RecommendationMixItem[]>([]);
  const [notesById, setNotesById] = React.useState<Record<string, string>>({});
  const [errorById, setErrorById] = React.useState<Record<string, string>>({});
  const [flashMsg, setFlashMsg] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const query = useQuery({
    queryKey: ['recommendations', statusFilter, selectedZone, searchQuery],
    queryFn: () =>
      listRecommendationsQueue({
        status: statusFilter,
        zoneId: selectedZone,
        search: searchQuery,
      }),
  });

  const approverUid = access.status === 'authorized' ? access.uid : 'staff_preview';

  const cropName = (cropId: string) => crops.find((c) => c.id === cropId)?.name[lang] ?? cropId;
  const districtName = (districtId: string) =>
    districts.find((d) => d.id === districtId)?.name[lang] ?? districtId;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
  };

  const handleApprove = async (
    item: RecommendationQueueItem,
    customMix?: RecommendationMixItem[],
  ) => {
    if (customMix) {
      const check = validateMixShares(customMix);
      if (!check.valid) {
        setErrorById((prev) => ({
          ...prev,
          [item.id]: t('approvals.shareSumError', { pct: check.totalPct }),
        }));
        return;
      }
    }
    setBusyId(item.id);
    setErrorById((prev) => ({ ...prev, [item.id]: '' }));
    try {
      await approveRecommendation({
        id: item.id,
        approverUid,
        mix: customMix,
        note: notesById[item.id],
      });
      setEditingId(null);
      setFlashMsg(t('approvals.pushRecorded'));
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item: RecommendationQueueItem) => {
    const note = (notesById[item.id] ?? '').trim();
    if (!note) {
      setErrorById((prev) => ({ ...prev, [item.id]: t('approvals.rejectReasonRequired') }));
      return;
    }
    setBusyId(item.id);
    setErrorById((prev) => ({ ...prev, [item.id]: '' }));
    try {
      await rejectRecommendation({ id: item.id, approverUid, note });
      setFlashMsg(t('approvals.rejectedDone'));
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (item: RecommendationQueueItem) => {
    setEditingId(item.id);
    setDraftMix(item.recommendation.mix.map((m) => ({ ...m })));
    setErrorById((prev) => ({ ...prev, [item.id]: '' }));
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
            <option value="pending">{t('approvals.statusDraft')}</option>
            <option value="approved">{t('approvals.statusApproved')}</option>
            <option value="rejected">{t('approvals.statusRejected')}</option>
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
            <span>{t('approvals.autoSendLabel')}</span>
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
            <CardTitle>{t('approvals.emptyTitle')}</CardTitle>
            <CardDescription>{t('approvals.emptyBody')}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const rec = item.recommendation;
            const isEditing = editingId === item.id;
            const err = errorById[item.id];
            const mixCheck = validateMixShares(isEditing ? draftMix : rec.mix);

            return (
              <Card key={item.id}>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/farmers/detail?id=${encodeURIComponent(rec.farmerId)}`}
                        className="text-base font-semibold text-primary hover:underline"
                      >
                        {item.farmerName}
                      </Link>
                      <Badge
                        variant={
                          rec.status === 'approved'
                            ? 'default'
                            : rec.status === 'rejected'
                              ? 'danger'
                              : 'todo'
                        }
                      >
                        {rec.status}
                      </Badge>
                      {item.floodProne && <Badge variant="danger">Flood-prone</Badge>}
                    </div>
                    <CardDescription className="mt-1">
                      {item.farmerVillage}, {districtName(item.districtId)} ({item.stateId}) ·{' '}
                      {t('approvals.plotLabel')}: {item.plotName} ({item.plotAreaAcres} acre,{' '}
                      {item.soilType}, {item.waterSources.join(', ')}) ·{' '}
                      {t('approvals.targetSowLabel')}: {rec.targetSowDate}
                    </CardDescription>
                  </div>
                  {rec.engineVersion && (
                    <Badge variant="outline">
                      {t('approvals.engineLabel')}: {rec.engineVersion}
                    </Badge>
                  )}
                </CardHeader>

                <CardContent className="space-y-4">
                  <div>
                    <div className="mb-2 text-xs font-semibold text-ink-muted">
                      {t('approvals.rankedTitle')}
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      {rec.ranked.map((r) => (
                        <div
                          key={r.variantId}
                          className="rounded-md border border-border p-3 text-xs"
                        >
                          <div className="flex items-center justify-between font-semibold text-ink">
                            <span>
                              {cropName(r.cropId)} ({r.verdict})
                            </span>
                            <span>
                              {t('approvals.scoreLabel')} {r.score} · {t('approvals.riskLabel')}{' '}
                              {r.riskPct}%
                            </span>
                          </div>
                          <div className="mt-1 text-ink-muted">
                            {t('approvals.investLabel')}: {formatINR(r.investmentPerAcre)} ·{' '}
                            {t('approvals.returnLabel')}: {formatINR(r.returnPerAcre)}
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {r.reasons.map((reason) => (
                              <Badge key={reason} variant="secondary">
                                {reason}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-semibold text-ink-muted">
                      {t('approvals.mixTitle')}
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {(isEditing ? draftMix : rec.mix).map((m, idx) => (
                        <div
                          key={m.variantId}
                          className="flex items-center gap-2 rounded-md border border-border bg-surface-muted px-3 py-1.5 text-xs"
                        >
                          <span className="font-medium text-ink">{m.variantId}</span>
                          {isEditing ? (
                            <Input
                              type="number"
                              min={0}
                              max={100}
                              step={5}
                              value={Math.round(m.share * 100)}
                              onChange={(e) => {
                                const pct = Number(e.target.value) || 0;
                                setDraftMix((prev) =>
                                  prev.map((row, j) =>
                                    j === idx ? { ...row, share: pct / 100 } : row,
                                  ),
                                );
                              }}
                              className="h-7 w-20"
                            />
                          ) : (
                            <Badge variant="default">{Math.round(m.share * 100)}%</Badge>
                          )}
                        </div>
                      ))}
                    </div>
                    {isEditing && !mixCheck.valid && (
                      <p className="mt-1 text-xs text-danger">
                        {t('approvals.shareSumError', { pct: mixCheck.totalPct })}
                      </p>
                    )}
                  </div>

                  <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
                    <label className="space-y-1 text-xs font-medium text-ink-muted">
                      <span>{t('approvals.noteLabel')}</span>
                      <Input
                        value={notesById[item.id] ?? rec.note ?? ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder={t('approvals.notePlaceholder')}
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {isEditing ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busyId === item.id || !mixCheck.valid}
                            onClick={() => void handleApprove(item, draftMix)}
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
                            onClick={() => void handleApprove(item)}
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
                            variant="destructive"
                            size="sm"
                            disabled={busyId === item.id}
                            onClick={() => void handleReject(item)}
                          >
                            <X className="h-4 w-4" />
                            <span>{t('approvals.btnReject')}</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {err && (
                    <p className="text-xs font-medium text-danger" role="alert">
                      {err}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
