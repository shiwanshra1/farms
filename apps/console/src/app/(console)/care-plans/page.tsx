'use client';

import { useSearchParams } from 'next/navigation';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { careFor, crops, variants } from '@/features/contentViews/contentViews';
import { useLocal } from '@/features/contentViews/useLocal';

/** C10 Care plans: the tasks of one crop variant by day, organic option first. No reads. */
function CarePlans() {
  const { t } = useTranslation();
  const local = useLocal();
  const params = useSearchParams();
  const [cropId, setCropId] = React.useState(params.get('crop') ?? crops[0]?.id ?? '');
  const mine = variants.filter((v) => v.cropId === cropId);
  const [variantId, setVariantId] = React.useState('');
  const vid = mine.some((v) => v.id === variantId) ? variantId : (mine[0]?.id ?? '');
  const tasks = careFor(vid);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('contentViews.careTitle')}</CardTitle>
        <CardDescription>{t('contentViews.careBody')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-2">
            {t('contentViews.crop')}
            <select className="rounded border border-border bg-surface px-2 py-1" value={cropId} onChange={(e) => setCropId(e.target.value)} data-testid="care-crop">
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {local(c.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            {t('contentViews.variant')}
            <select className="rounded border border-border bg-surface px-2 py-1" value={vid} onChange={(e) => setVariantId(e.target.value)}>
              {mine.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.agroRegionId} · {v.season} · {v.sowingWindow.from}→{v.sowingWindow.to} · {v.durationDays} {t('contentViews.days')}
                </option>
              ))}
            </select>
          </label>
        </div>
        {tasks.length === 0 ? <p className="text-sm text-ink-muted">{t('contentViews.noTasks')}</p> : null}
        <ol className="space-y-2">
          {tasks.map((task) => (
            <li key={task.id} className="rounded-md border border-border p-3 text-sm" data-testid={`task-${task.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {t('contentViews.day')} {task.dayOffset}
                </Badge>
                <span className="font-medium">{local(task.title)}</span>
                <Badge variant="outline">{task.kind}</Badge>
                {task.avoidRain ? <Badge variant="weather">{t('contentViews.avoidRain')}</Badge> : null}
              </div>
              {task.organicOption ? (
                <p className="mt-1">
                  <Badge variant="default">{t('contentViews.organic')}</Badge> {local(task.organicOption)}
                </p>
              ) : null}
              <p className="mt-1 text-ink-muted">{local(task.howTo)}</p>
              {task.quantity ? <p className="mt-1 text-xs">{local(task.quantity)}</p> : null}
            </li>
          ))}
        </ol>
        <p className="text-xs text-ink-muted">{t('contentViews.editNote')}</p>
      </CardContent>
    </Card>
  );
}

export default function CarePlansPage() {
  return (
    <React.Suspense fallback={null}>
      <CarePlans />
    </React.Suspense>
  );
}
