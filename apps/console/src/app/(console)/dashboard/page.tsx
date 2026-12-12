'use client';

import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function DashboardPage() {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('pages.dashboardTitle')}</CardTitle>
        <CardDescription>{t('pages.dashboardBody')}</CardDescription>
      </CardHeader>
      <CardContent />
    </Card>
  );
}
