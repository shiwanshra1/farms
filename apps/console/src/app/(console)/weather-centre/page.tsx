'use client';

import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { contentData } from '@anvaddya/content';
import { todayIST } from '@anvaddya/shared';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { loadCentre } from '@/features/contentViews/centreApi';
import { upcoming, type CentreEvent } from '@/features/contentViews/weatherCentre';

const THRESHOLD_KEYS = ['heavyRainMm', 'veryHeavyRainMm', 'highWindKmh', 'heatC', 'coldC', 'frostC', 'dryDays'] as const;

/**
 * C13 Weather and risk centre: risk events in the next 10 days by zone (drafts are approved or
 * marked a false alarm on the Approvals page), the weather thresholds the scan uses, and a link to
 * the seasonal outlook (ML page). Cost: 3 queries (≤ 50 reads each) on open.
 */
export default function WeatherCentrePage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const [events, setEvents] = React.useState<CentreEvent[] | null>(null);
  const [isDemo, setIsDemo] = React.useState(false);
  const [error, setError] = React.useState(false);
  const today = todayIST();
  React.useEffect(() => {
    loadCentre(today).then(
      (r) => {
        setEvents(r.events);
        setIsDemo(r.isDemo);
      },
      () => setError(true),
    );
  }, [today]);
  const zones = access.status === 'authorized' && access.role !== 'admin' ? access.zones : 'all';
  const shown = events ? upcoming(events, today, 10, zones) : [];
  const th = contentData.thresholds as Record<string, unknown>;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t('contentViews.centreTitle')}</CardTitle>
          <CardDescription>{t('contentViews.centreBody')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {isDemo && <p className="text-xs text-todo-fg">{t('callList.demo')}</p>}
          {error && <p className="text-danger">{t('callList.error')}</p>}
          {events && shown.length === 0 ? <p className="text-ink-muted" data-testid="centre-empty">{t('contentViews.noEvents')}</p> : null}
          <table className="w-full">
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className="border-t border-border" data-testid={`centre-${e.id}`}>
                  <td className="py-1">
                    {e.from} → {e.to}
                  </td>
                  <td>{t(`callList.threat.${e.threat}`)}</td>
                  <td>
                    <Badge variant={e.severity >= 3 ? 'danger' : 'todo'}>
                      {t('contentViews.severity')} {e.severity}
                    </Badge>
                  </td>
                  <td>{(e.zoneIds ?? []).join(', ') || '—'}</td>
                  <td>{t('contentViews.farmers', { count: e.affectedFarmerIds.length })}</td>
                  <td>{e.status === 'draft' ? <Link className="text-primary underline" href="/approvals">{t('contentViews.review')}</Link> : <Badge variant="secondary">{t(`contentViews.status.${e.status}`)}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('contentViews.thresholds')}</CardTitle>
          <CardDescription>
            {t('contentViews.thresholdsBody')}{' '}
            <Link className="text-primary underline" href="/ml">
              {t('contentViews.outlookLink')}
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            {THRESHOLD_KEYS.map((k) => (
              <div key={k}>
                <dt className="text-ink-muted">{t(`contentViews.th.${k}`)}</dt>
                <dd className="font-medium">{String(th[k] ?? '—')}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
