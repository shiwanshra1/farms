'use client';

import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function ApprovalsPage() {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('pages.approvalsTitle')}</CardTitle>
        <CardDescription>{t('pages.approvalsBody')}</CardDescription>
      </CardHeader>
      <CardContent />
    </Card>
  );
}
