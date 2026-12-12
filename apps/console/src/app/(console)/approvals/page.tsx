'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RecommendationsQueue } from '@/features/approvals/components/RecommendationsQueue';

export default function ApprovalsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = React.useState<'recommendations' | 'risk'>('recommendations');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t('pages.approvalsTitle')}</h1>
          <p className="text-xs text-ink-muted">{t('pages.approvalsBody')}</p>
        </div>

        <div className="flex gap-2">
          <Button
            variant={tab === 'recommendations' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('recommendations')}
          >
            {t('approvals.tabRecommendations')}
          </Button>
          <Button
            variant={tab === 'risk' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('risk')}
          >
            {t('approvals.tabRiskAlerts')}
          </Button>
        </div>
      </div>

      {tab === 'recommendations' ? (
        <RecommendationsQueue />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{t('approvals.tabRiskAlerts')}</CardTitle>
            <CardDescription>{t('approvals.riskTabComingInC6')}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}
