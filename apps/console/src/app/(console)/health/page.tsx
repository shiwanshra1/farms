'use client';

import type { AdminHealthRes } from '@anvaddya/shared';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fetchHealth } from '@/features/health/api';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm last:border-0">
      <span className="text-ink-muted">{label}</span>
      <span className="text-ink tabular-nums">{children}</span>
    </div>
  );
}

/** C11 Data health: one Worker call (2 D1 queries, 5 KV reads), 0 Firestore reads. */
export default function HealthPage() {
  const { t } = useTranslation();
  const [data, setData] = React.useState<AdminHealthRes | null | undefined>(undefined);
  const [error, setError] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(false);
    setData(undefined);
    try {
      setData(await fetchHealth());
    } catch {
      setError(true);
    }
  }, []);
  React.useEffect(() => {
    void load();
  }, [load]);

  const none = t('health.none');
  const imp = data?.mandiImport;
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>{t('health.title')}</CardTitle>
          <CardDescription>{t('health.body')}</CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          {t('health.refresh')}
        </Button>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-danger">{t('health.loadError')}</p>
        ) : data === undefined ? (
          <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>
        ) : data === null ? (
          <p className="text-sm text-ink-muted">{t('health.noApi')}</p>
        ) : (
          <div data-testid="health">
            <Row label={t('health.lastImport')}>
              {imp ? (
                <span className="flex items-center gap-2">
                  {imp.finishedAt ?? imp.startedAt}
                  <Badge variant={imp.ok ? 'default' : 'danger'}>
                    {imp.ok ? t('health.ok') : t('health.failed')}
                  </Badge>
                </span>
              ) : (
                t('health.never')
              )}
            </Row>
            {data.mandiRunning && (
              <p className="py-2 text-sm text-todo-fg">{t('health.running', data.mandiRunning)}</p>
            )}
            {imp && (
              <>
                <Row label={t('health.rows', { count: imp.rows })}>
                  {t('health.matched', { pct: imp.matchedPct })}
                </Row>
                <Row label={t('health.districts', { count: imp.districts })}>{''}</Row>
                {imp.unmatched.length > 0 && (
                  <Row label={t('health.unmatched')}>
                    {imp.unmatched.map((u) => `${u.pair} → ${u.rows}`).join(', ')}
                  </Row>
                )}
                {imp.failures.length > 0 && (
                  <Row label={t('health.failures')}>{imp.failures.join('; ')}</Row>
                )}
              </>
            )}
            <Row label={t('health.markets30d')}>{data.mandiMarkets30d}</Row>
            <Row label={t('health.latestPrice')}>{data.latestPriceDate ?? none}</Row>
            <Row label={t('health.places')}>{data.placesVersion ?? none}</Row>
            <Row label={t('health.gps')}>
              <Badge variant={data.gpsDataLoaded ? 'default' : 'danger'}>
                {data.gpsDataLoaded ? t('health.loaded') : t('health.missing')}
              </Badge>
            </Row>
            <Row label={t('health.forecastWrites')}>
              {data.forecastWritesToday} / {data.forecastWriteCap}
            </Row>
            {data.d1WriteBudget !== undefined && (
              <Row label={t('health.d1Writes')}>
                <Badge
                  variant={(data.d1WritesToday ?? 0) >= data.d1WriteBudget ? 'danger' : 'default'}
                >
                  {(data.d1WritesToday ?? 0).toLocaleString('en-IN')} /{' '}
                  {data.d1WriteBudget.toLocaleString('en-IN')}
                </Badge>
              </Row>
            )}
            {data.pilotDataDistricts !== undefined && (
              <Row label={t('health.pilot')}>
                {t('health.pilotValue', {
                  count: data.pilotDataDistricts,
                  skipped: data.mandiSkipped ?? 0,
                })}
              </Row>
            )}
            {data.mlDriftFlagged && data.mlDriftFlagged.length > 0 && (
              <Row label={t('health.mlDrift')}>
                <Badge variant="danger">
                  {t('health.mlDriftValue', { models: data.mlDriftFlagged.join(', ') })}
                </Badge>
              </Row>
            )}
            <Row label={t('health.content')}>{data.contentVersion ?? none}</Row>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
