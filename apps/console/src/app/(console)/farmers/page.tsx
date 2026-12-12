'use client';

import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function FarmersPage() {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('pages.farmersTitle')}</CardTitle>
        <CardDescription>{t('pages.farmersBody')}</CardDescription>
      </CardHeader>
      <CardContent />
    </Card>
  );
}
