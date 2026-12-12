'use client';

import { crops } from '@anvaddya/content';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckSquare, Inbox, MapPin, Sprout, Users } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { loadDashboardMetrics } from '../api';
import { PlotsMap } from './PlotsMap';

export function DashboardView() {
  const { t, i18n } = useTranslation();
  const { selectedZone } = useConsole();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const query = useQuery({
    queryKey: ['dashboard', selectedZone],
    queryFn: () => loadDashboardMetrics(selectedZone),
  });

  const m = query.data;
  const cropName = (cropId: string) => crops.find((c) => c.id === cropId)?.name[lang] ?? cropId;

  if (query.isLoading || !m) {
    return <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t('pages.dashboardTitle')}</h1>
          <p className="text-xs text-ink-muted">{t('pages.dashboardBody')}</p>
        </div>
        <div className="flex items-center gap-2">
          {m.isDemo && <Badge variant="todo">Demo</Badge>}
          <Badge variant="outline">
            {t('dashboard.readBudgetBadge', { reads: m.firestoreReadsUsed })}
          </Badge>
        </div>
      </div>

      {m.isDemo && (
        <div className="flex items-center gap-2 rounded-md border border-turmeric-300 bg-todo-soft px-3 py-2 text-xs text-todo-fg">
          <Badge variant="todo">Demo</Badge>
          <span>{t('farmers.demoBanner')}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/farmers" className="block">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiFarmersOnboarded')}</span>
                <Users className="h-4 w-4 text-primary" />
              </div>
              <CardTitle className="text-2xl">
                {m.farmersOnboarded}{' '}
                <span className="text-sm font-normal text-ink-muted">/ {m.farmersTarget}</span>
              </CardTitle>
              <CardDescription>
                {t('dashboard.targetBadge', { target: m.farmersTarget })}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/farmers" className="block">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiWeeklyActive')}</span>
                <Users className="h-4 w-4 text-success" />
              </div>
              <CardTitle className="text-2xl">{m.weeklyActiveFarmers}</CardTitle>
              <CardDescription>
                {m.farmersOnboarded > 0
                  ? `${Math.round((m.weeklyActiveFarmers / m.farmersOnboarded) * 100)}%`
                  : '0%'}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/farmers" className="block">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiPlotsAcres')}</span>
                <MapPin className="h-4 w-4 text-primary" />
              </div>
              <CardTitle className="text-2xl">{m.plotsCount}</CardTitle>
              <CardDescription>
                {t('dashboard.acresTotal', { acres: m.totalAcres })}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/farmers" className="block">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiCropsRunning')}</span>
                <Sprout className="h-4 w-4 text-success" />
              </div>
              <CardTitle className="text-2xl">{m.cropsRunningCount}</CardTitle>
              <CardDescription>
                {m.cropsByCrop.map((c) => `${cropName(c.cropId)}: ${c.count}`).join(' · ') ||
                  t('dashboard.noData')}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/approvals" className="block">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiRecommendations')}</span>
                <CheckSquare className="h-4 w-4 text-todo" />
              </div>
              <CardTitle className="text-2xl">{m.recommendationsPending}</CardTitle>
              <CardDescription>
                {t('dashboard.pendingCount', { count: m.recommendationsPending })} ·{' '}
                {t('dashboard.approvedCount', { count: m.recommendationsApproved })}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/approvals" className="block">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiRiskAlerts')}</span>
                <AlertTriangle className="h-4 w-4 text-weather" />
              </div>
              <CardTitle className="text-2xl">{m.riskAlertsSentOrApproved}</CardTitle>
              <CardDescription>
                {t('dashboard.actedCount', { count: m.riskAlertsActedOn })}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/farmers" className="block sm:col-span-2">
          <Card className="transition-colors hover:border-primary">
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>{t('dashboard.kpiServiceRequests')}</span>
                <Inbox className="h-4 w-4 text-primary" />
              </div>
              <CardTitle className="text-2xl">{m.serviceRequestsTotal}</CardTitle>
              <CardDescription>
                {t('dashboard.openCount', { count: m.serviceRequestsOpen })} ·{' '}
                {m.serviceRequestsByType.map((s) => `${s.type}: ${s.count}`).join(' · ') ||
                  t('dashboard.noData')}
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('dashboard.mapTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <PlotsMap features={m.plotFeatures} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.cropsByTypeTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {m.cropsByCrop.length === 0 ? (
              <p className="text-ink-muted">{t('dashboard.noData')}</p>
            ) : (
              m.cropsByCrop.map((row) => (
                <div key={row.cropId} className="flex items-center justify-between">
                  <span className="font-medium text-ink">{cropName(row.cropId)}</span>
                  <Badge variant="default">{row.count}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.requestsBreakdownTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {m.serviceRequestsByStatus.length === 0 ? (
              <p className="text-ink-muted">{t('dashboard.noData')}</p>
            ) : (
              m.serviceRequestsByStatus.map((row) => (
                <div key={row.status} className="flex items-center justify-between">
                  <span className="font-medium text-ink">{row.status}</span>
                  <Badge variant="secondary">{row.count}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.limitsTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs text-ink-muted">
            <div>{t('dashboard.limitsReads')}</div>
            <div>{t('dashboard.limitsWrites')}</div>
            <div>{t('dashboard.limitsWorker')}</div>
            <div>{t('dashboard.limitsEsri')}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
