'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { BOOKING_SERVICES, formatINR, RATE_UNITS } from '@anvaddya/shared';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { listRateCards, saveRateCard, type RateCardRow } from '@/features/ops/api';
import { buildRateCard, type RateCardError, type RateCardForm } from '@/features/ops/ops';

const select = 'h-9 w-full rounded-md border border-input bg-surface px-2 text-sm text-ink';

/**
 * C18 Rate cards and fees: price per unit per service per zone, and the platform fee. The Worker
 * reads `{zone}_{service}_{unit}` when a job is done. Cost: a handful of reads per zone; 1 write per save.
 */
export default function RateCardsPage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const isAdmin = access.status === 'authorized' && access.role === 'admin';
  const firstZone = access.status === 'authorized' ? (access.zones[0] ?? '') : '';
  const [form, setForm] = React.useState<RateCardForm>({ zoneId: firstZone, service: 'labour', unit: 'worker_day', workType: '', min: '', max: '', feeKind: 'pct', feeValue: '5' });
  const set = (p: Partial<RateCardForm>) => setForm((f) => ({ ...f, ...p }));
  const [cards, setCards] = React.useState<RateCardRow[]>([]);
  const [error, setError] = React.useState<RateCardError | 'save' | null>(null);
  const [busy, setBusy] = React.useState(false);

  const zone = form.zoneId.trim();
  React.useEffect(() => {
    if (!zone) return setCards([]);
    let live = true;
    const h = setTimeout(() => void listRateCards(zone).then((c) => live && setCards(c), () => live && setCards([])), 300);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [zone]);

  const save = async () => {
    const r = buildRateCard(form);
    if (!r.ok) return setError(r.error);
    setBusy(true);
    setError(null);
    try {
      await saveRateCard(r.id, r.doc, !cards.some((c) => c.id === r.id));
      setCards(await listRateCards(zone));
    } catch {
      setError('save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('ops.rateCards.title')}</CardTitle>
        <CardDescription>{t('ops.rateCards.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="block max-w-xs text-sm">
          {t('ops.rateCards.zone')}
          <Input value={form.zoneId} onChange={(e) => set({ zoneId: e.target.value })} data-testid="rc-zone" />
        </label>
        {!zone && <p className="text-sm text-ink-muted">{t('ops.rateCards.pickZone')}</p>}
        {zone && cards.length === 0 && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
        <ul className="divide-y divide-border rounded-md border border-border">
          {cards.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm" data-testid={`rc-${c.id}`}>
              <span className="font-medium">
                {t(`ops.services.${c.service}`, { defaultValue: c.service })}
                {c.workType ? ` · ${c.workType}` : ''}
              </span>
              <span>
                {formatINR(c.priceRs.min)} – {formatINR(c.priceRs.max)} {t(`ops.rateCards.units.${c.unit}`, { defaultValue: c.unit })}
              </span>
              <span className="text-ink-muted">{t(`ops.rateCards.feeShow.${c.fee.kind}`, { value: c.fee.kind === 'fixed' ? formatINR(c.fee.value) : c.fee.value })}</span>
            </li>
          ))}
        </ul>
        {isAdmin ? (
          <div className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-4">
            <label className="text-sm">
              {t('ops.rateCards.service')}
              <select className={select} value={form.service} onChange={(e) => set({ service: e.target.value as RateCardForm['service'] })}>
                {BOOKING_SERVICES.map((s) => (
                  <option key={s} value={s}>
                    {t(`ops.services.${s}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t('ops.rateCards.unit')}
              <select className={select} value={form.unit} onChange={(e) => set({ unit: e.target.value as RateCardForm['unit'] })}>
                {RATE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {t(`ops.rateCards.units.${u}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm sm:col-span-2">
              {t('ops.rateCards.workType')}
              <Input value={form.workType} maxLength={40} onChange={(e) => set({ workType: e.target.value })} />
            </label>
            <label className="text-sm">
              {t('ops.rateCards.min')}
              <Input inputMode="numeric" value={form.min} onChange={(e) => set({ min: e.target.value })} data-testid="rc-min" />
            </label>
            <label className="text-sm">
              {t('ops.rateCards.max')}
              <Input inputMode="numeric" value={form.max} onChange={(e) => set({ max: e.target.value })} data-testid="rc-max" />
            </label>
            <label className="text-sm">
              {t('ops.rateCards.fee')}
              <select className={select} value={form.feeKind} onChange={(e) => set({ feeKind: e.target.value as RateCardForm['feeKind'] })}>
                <option value="pct">{t('ops.rateCards.feeKinds.pct')}</option>
                <option value="fixed">{t('ops.rateCards.feeKinds.fixed')}</option>
              </select>
            </label>
            <label className="text-sm">
              {t('ops.rateCards.feeValue')}
              <Input inputMode="decimal" value={form.feeValue} onChange={(e) => set({ feeValue: e.target.value })} />
            </label>
            <div className="flex items-center gap-3 sm:col-span-4">
              <Button disabled={busy} onClick={() => void save()} data-testid="rc-save">
                {t('ops.rateCards.add')}
              </Button>
              {error && <span className="text-sm text-danger">{error === 'save' ? t('ops.saveError') : t(`ops.rateCards.errors.${error}`)}</span>}
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">{t('ops.rateCards.adminOnly')}</p>
        )}
      </CardContent>
    </Card>
  );
}
