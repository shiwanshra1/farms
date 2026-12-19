'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { BOOKING_SLOTS, formatINR } from '@anvaddya/shared';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { listActivePartners, listBookings, patchBooking, type Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import { assignPatch, DISPATCH_COLUMNS, dispatchActions, groupBookings, nearestPartners, type BoardBooking, type BoardPartner } from '@/features/ops/ops';
import { usePaged } from '@/features/ops/usePaged';

type Panel = { id: string; kind: 'assign' | 'reschedule' | 'cancel' } | null;

/**
 * C16 Bookings dispatch: board New → Assigned → On the way → Done → Paid (25 per page, Load more),
 * assign the nearest available verified partner, reschedule, cancel, mark paid.
 * Cost: ≤ 25 reads per page; ≤ 100 reads when Assign opens (active partners, once); 1 write per action.
 */
export default function BookingsDispatchPage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const load = React.useMemo(() => (access.status === 'authorized' ? (after: Cursor) => listBookings(access, after) : null), [access]);
  const board = usePaged<BoardBooking>(load);
  const [panel, setPanel] = React.useState<Panel>(null);
  const [partners, setPartners] = React.useState<BoardPartner[] | null>(null);
  const [date, setDate] = React.useState('');
  const [slot, setSlot] = React.useState<(typeof BOOKING_SLOTS)[number]>('morning');
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [saveError, setSaveError] = React.useState(false);
  const cols = groupBookings(board.items);

  const act = async (id: string, patch: Record<string, unknown>) => {
    setBusy(true);
    setSaveError(false);
    try {
      await patchBooking(id, patch);
      board.patch(id, patch as Partial<BoardBooking>);
      setPanel(null);
    } catch {
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  };
  const open = async (b: BoardBooking, kind: NonNullable<Panel>['kind']) => {
    setPanel({ id: b.id, kind });
    setDate(b.date);
    setSlot(b.slot);
    setReason('');
    if (kind === 'assign' && !partners) setPartners(await listActivePartners().catch(() => []));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('ops.dispatch.title')}</CardTitle>
        <CardDescription>{t('ops.dispatch.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <BoardStatus isDemo={board.isDemo} loading={board.loading} error={board.error} hasMore={!!board.next} onRetry={() => void board.reload()} onMore={() => void board.more()} />
        {saveError && <p className="text-sm text-danger">{t('ops.saveError')}</p>}
        <div className="grid gap-3 lg:grid-cols-5">
          {DISPATCH_COLUMNS.map((c) => (
            <section key={c} className="space-y-2 rounded-md bg-surface-sunken p-2" data-testid={`col-${c}`}>
              <h3 className="px-1 text-sm font-semibold text-ink">
                {t(`ops.dispatch.columns.${c}`)} ({cols[c].length})
              </h3>
              {cols[c].length === 0 && <p className="px-1 text-xs text-ink-muted">{t('ops.empty')}</p>}
              {cols[c].map((b) => {
                const can = dispatchActions(b.status);
                const near = panel?.id === b.id && panel.kind === 'assign' ? nearestPartners(b, partners ?? []) : [];
                return (
                  <article key={b.id} className="space-y-1.5 rounded-md border border-border bg-surface p-2 text-sm" data-testid={`booking-${b.id}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{t(`ops.services.${b.service}`)}</span>
                      {b.status === 'dispatch' && <Badge variant="todo">{t('ops.dispatch.noRing')}</Badge>}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {b.workType} · {b.date} · {t(`ops.dispatch.slots.${b.slot}`)}
                    </p>
                    {b.partnerName && <p className="text-xs">{t('ops.dispatch.partner', { name: b.partnerName })}</p>}
                    {b.status === 'done' && b.payerMark && <Badge variant="todo">{t('ops.dispatch.payerMark', { ref: b.payerMark.upiRef ? ` · ${b.payerMark.upiRef}` : '' })}</Badge>}
                    {b.priceRs !== undefined ? (
                      <p className="text-xs">{t('ops.dispatch.price', { amount: formatINR(b.priceRs) })}</p>
                    ) : b.estimate ? (
                      <p className="text-xs text-ink-muted">{t('ops.dispatch.estimate', { min: formatINR(b.estimate.minRs), max: formatINR(b.estimate.maxRs) })}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-1">
                      {can.assign && (
                        <Button size="sm" onClick={() => void open(b, 'assign')} data-testid={`assign-${b.id}`}>
                          {t('ops.dispatch.assign')}
                        </Button>
                      )}
                      {can.reschedule && (
                        <Button size="sm" variant="outline" onClick={() => void open(b, 'reschedule')}>
                          {t('ops.dispatch.reschedule')}
                        </Button>
                      )}
                      {can.cancel && (
                        <Button size="sm" variant="ghost" onClick={() => void open(b, 'cancel')}>
                          {t('ops.dispatch.cancelJob')}
                        </Button>
                      )}
                      {can.markPaid && (
                        <Button size="sm" disabled={busy} onClick={() => void act(b.id, { status: 'paid' })} data-testid={`paid-${b.id}`}>
                          {t('ops.dispatch.markPaid')}
                        </Button>
                      )}
                    </div>
                    {panel?.id === b.id && panel.kind === 'assign' && (
                      <div className="space-y-1 border-t border-border pt-2">
                        <p className="text-xs font-semibold">{t('ops.dispatch.assignTitle')}</p>
                        {partners && near.length === 0 && <p className="text-xs text-ink-muted">{t('ops.dispatch.noPartners')}</p>}
                        {near.map((p) => (
                          <Button key={p.id} size="sm" variant="outline" className="w-full justify-between" disabled={busy} onClick={() => void act(b.id, assignPatch(p))} data-testid={`pick-${p.id}`}>
                            <span>{t('ops.dispatch.pick', { name: p.name })}</span>
                            <span className="text-ink-muted">{t('ops.dispatch.ring', { count: p.ring })}</span>
                          </Button>
                        ))}
                      </div>
                    )}
                    {panel?.id === b.id && panel.kind === 'reschedule' && (
                      <div className="space-y-1 border-t border-border pt-2">
                        <label className="block text-xs">
                          {t('ops.dispatch.date')}
                          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                        </label>
                        <label className="block text-xs">
                          {t('ops.dispatch.slot')}
                          <select value={slot} onChange={(e) => setSlot(e.target.value as typeof slot)} className="h-9 w-full rounded-md border border-input bg-surface px-2 text-sm">
                            {BOOKING_SLOTS.filter((s) => s !== 'time').map((s) => (
                              <option key={s} value={s}>
                                {t(`ops.dispatch.slots.${s}`)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <Button size="sm" disabled={busy || !date} onClick={() => void act(b.id, { date, slot })}>
                          {t('ops.save')}
                        </Button>
                      </div>
                    )}
                    {panel?.id === b.id && panel.kind === 'cancel' && (
                      <div className="space-y-1 border-t border-border pt-2">
                        <label className="block text-xs">
                          {t('ops.dispatch.reason')}
                          <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
                        </label>
                        <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={() => void act(b.id, { status: 'cancelled', cancelReason: reason.trim() })}>
                          {t('ops.dispatch.cancelJob')}
                        </Button>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
