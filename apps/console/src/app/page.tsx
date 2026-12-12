'use client';

import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';

export default function HomePage() {
  const { access } = useConsole();
  const { t } = useTranslation();
  const router = useRouter();

  React.useEffect(() => {
    if (access.status === 'authorized') {
      router.replace('/dashboard');
    } else if (access.status !== 'loading') {
      router.replace('/login');
    }
  }, [access.status, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>
    </div>
  );
}
