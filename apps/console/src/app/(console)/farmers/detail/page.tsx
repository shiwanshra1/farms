'use client';

import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function FarmerDetailPage() {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('pages.farmerDetailTitle')}</CardTitle>
        <CardDescription>{t('pages.farmerDetailBody')}</CardDescription>
      </CardHeader>
      <CardContent />
    </Card>
  );
}
