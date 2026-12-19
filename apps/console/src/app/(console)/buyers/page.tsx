'use client';

import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { BUYER_KINDS } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { deleteBuyer, listBuyers, saveBuyer } from '@/features/buyersDir/api';
import { buildBuyer, emptyBuyerForm, toForm, type BuyerForm, type DirBuyer } from '@/features/buyersDir/buyersDir';
import { districts } from '@/features/contentViews/contentViews';
import { useLocal } from '@/features/contentViews/useLocal';

/**
 * C20 Mandi and buyers: the buyers directory farmers see on Sell (§9.2), per district. Add, edit,
 * verify, delete; each write adds an audit row. Mandi import status lives on Data health.
 * Cost: ≤ 100 reads per district; 1 write per save.
 */
export default function BuyersPage() {
  const { t } = useTranslation();
  const local = useLocal();
  const [districtId, setDistrictId] = React.useState(districts[0]?.id ?? '');
  const [items, setItems] = React.useState<DirBuyer[]>([]);
  const [isDemo, setIsDemo] = React.useState(false);
  const [editing, setEditing] = React.useState<string | 'new' | null>(null);
  const [form, setForm] = React.useState<BuyerForm>(emptyBuyerForm);
  const [error, setError] = React.useState<string | null>(null);
  const set = (p: Partial<BuyerForm>) => setForm((f) => ({ ...f, ...p }));

  const load = React.useCallback(() => {
    listBuyers(districtId).then(
      (r) => {
        setItems(r.items);
        setIsDemo(r.isDemo);
      },
      () => setError('load'),
    );
  }, [districtId]);
  React.useEffect(load, [load]);

  const save = async () => {
    const d = districts.find((x) => x.id === districtId);
    if (!d) return;
    const r = buildBuyer(form, { districtId: d.id, stateId: d.stateId });
    if (!r.ok) return setError(r.error);
    try {
      await saveBuyer(editing === 'new' ? null : editing, r.doc);
      setEditing(null);
      setError(null);
      load();
    } catch {
      setError('save');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('buyersDir.title')}</CardTitle>
        <CardDescription>
          {t('buyersDir.body')}{' '}
          <Link className="text-primary underline" href="/health">
            {t('buyersDir.mandiLink')}
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {isDemo && <p className="text-xs text-todo-fg">{t('callList.demo')}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <select className="rounded border border-border bg-surface px-2 py-1" value={districtId} onChange={(e) => setDistrictId(e.target.value)} data-testid="buyers-district">
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {local(d.name)}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            onClick={() => {
              setForm(emptyBuyerForm);
              setEditing('new');
            }}
            data-testid="buyers-add"
          >
            {t('buyersDir.add')}
          </Button>
        </div>
        {editing ? (
          <div className="grid gap-2 rounded-md border border-border p-3 md:grid-cols-2">
            <input className="rounded border border-border px-2 py-1" placeholder={t('buyersDir.name')} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            <select className="rounded border border-border px-2 py-1" value={form.kind} onChange={(e) => set({ kind: e.target.value as BuyerForm['kind'] })}>
              {BUYER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`buyersDir.kind.${k}`)}
                </option>
              ))}
            </select>
            <input className="rounded border border-border px-2 py-1" placeholder={t('buyersDir.phone')} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
            <input className="rounded border border-border px-2 py-1" placeholder={t('buyersDir.crops')} value={form.crops} onChange={(e) => set({ crops: e.target.value })} />
            <input className="rounded border border-border px-2 py-1 md:col-span-2" placeholder={t('buyersDir.note')} value={form.note} onChange={(e) => set({ note: e.target.value })} />
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.checked })} />
              WhatsApp
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.verified} onChange={(e) => set({ verified: e.target.checked })} />
              {t('buyersDir.verified')}
            </label>
            {error ? <p className="text-danger md:col-span-2">{t(`buyersDir.err.${error}`)}</p> : null}
            <div className="flex gap-2 md:col-span-2">
              <Button size="sm" onClick={() => void save()} data-testid="buyers-save">
                {t('buyersDir.save')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
                {t('buyersDir.cancel')}
              </Button>
            </div>
          </div>
        ) : null}
        {items.length === 0 ? <p className="text-ink-muted">{t('buyersDir.empty')}</p> : null}
        <table className="w-full">
          <tbody>
            {items.map((b) => (
              <tr key={b.id} className="border-t border-border" data-testid={`buyer-${b.id}`}>
                <td className="py-1 font-medium">{b.name}</td>
                <td>{t(`buyersDir.kind.${b.kind}`)}</td>
                <td className="font-mono text-xs">{b.phone}</td>
                <td className="text-xs">{b.cropIds.join(', ')}</td>
                <td>{b.verified ? <Badge variant="default">{t('buyersDir.verified')}</Badge> : <Badge variant="todo">{t('buyersDir.unverified')}</Badge>}</td>
                <td className="space-x-1 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setForm(toForm(b));
                      setEditing(b.id);
                    }}
                  >
                    {t('buyersDir.edit')}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => window.confirm(t('buyersDir.confirmDelete', { name: b.name })) && void deleteBuyer(b.id).then(load)}>
                    {t('buyersDir.delete')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
