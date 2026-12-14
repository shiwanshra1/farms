'use client';

import { Download, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiBase, apiFetch } from '@/lib/api';

/** PRD §6.6 (C23): admin-only export and erasure through the Worker; each writes one audit row. */
export function PrivacyCard({ farmerId }: { farmerId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [busy, setBusy] = React.useState<'export' | 'erase' | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const hasApi = !!apiBase();

  const onExport = async () => {
    setBusy('export');
    setMessage(null);
    try {
      const res = await apiFetch(`/v1/admin/privacy/${encodeURIComponent(farmerId)}/export`);
      const blob = new Blob([JSON.stringify(await res.json(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `farmer-${farmerId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMessage(t('privacy.failed', { code: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  };

  const onErase = async () => {
    const typed = window.prompt(t('privacy.eraseConfirm'));
    if (typed === null) return;
    if (typed.trim() !== farmerId) {
      setMessage(t('privacy.mismatch'));
      return;
    }
    setBusy('erase');
    setMessage(null);
    try {
      const res = await apiFetch(`/v1/admin/privacy/${encodeURIComponent(farmerId)}/erase`, {
        method: 'POST',
        body: JSON.stringify({ confirm: farmerId }),
      });
      const body = (await res.json()) as { deleted?: Record<string, number> };
      const count = Object.values(body.deleted ?? {}).reduce((n, x) => n + (typeof x === 'number' ? x : 0), 0);
      window.alert(t('privacy.erased', { count }));
      router.push('/farmers');
    } catch (e) {
      setMessage(t('privacy.failed', { code: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('privacy.title')}</CardTitle>
        <CardDescription>{hasApi ? t('privacy.body') : t('privacy.noApi')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={!hasApi || busy !== null} onClick={() => void onExport()}>
          <Download className="mr-1 h-4 w-4" />
          {busy === 'export' ? t('privacy.exporting') : t('privacy.export')}
        </Button>
        <Button variant="destructive" disabled={!hasApi || busy !== null} onClick={() => void onErase()}>
          <Trash2 className="mr-1 h-4 w-4" />
          {t('privacy.erase')}
        </Button>
        {message && <p className="w-full text-sm text-danger">{message}</p>}
      </CardContent>
    </Card>
  );
}
