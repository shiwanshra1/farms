'use client';

import { ArrowLeft, Clock } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { findLaterNavItem } from '@/lib/navigation';

export function ComingSoonView({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const item = findLaterNavItem(slug);
  const title = item ? t(`nav.${item.titleKey}`) : t('soon.badge');
  const phase = item ? t(`soon.${item.phase}`) : t('soon.later');

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <div className="mb-2 flex items-center gap-2">
            <Badge variant="todo">
              <Clock className="h-3 w-3" />
              <span>{t('soon.badge')}</span>
            </Badge>
            <Badge variant="secondary">{t('soon.phaseLabel', { phase })}</Badge>
            {item && <Badge variant="outline">{item.screenId}</Badge>}
          </div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{t('soon.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/dashboard">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" />
              <span>{t('soon.backToDashboard')}</span>
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
