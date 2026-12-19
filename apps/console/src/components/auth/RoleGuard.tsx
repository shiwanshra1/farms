'use client';

import { LogOut, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { getFirebaseAuth } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function RoleGuard({ children }: { children: React.ReactNode }) {
  const { access, signOut } = useConsole();
  const { t } = useTranslation();
  const router = useRouter();

  React.useEffect(() => {
    if (access.status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [access.status, router]);

  if (access.status === 'loading' || access.status === 'unauthenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>
      </div>
    );
  }

  if (access.status === 'no_access') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="w-full max-w-md border-danger-100">
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-md bg-danger-soft text-danger">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <CardTitle>{t('auth.noAccessTitle')}</CardTitle>
            <CardDescription>
              {t('auth.noAccessBody', {
                email: access.email ?? '—',
                role: access.role ?? t('auth.roleUnknown'),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* K3: the admin adds new staff by this id (Zones and staff page). */}
            <p className="text-xs text-ink-muted break-all" data-testid="my-uid">
              {t('auth.yourId', { uid: getFirebaseAuth()?.currentUser?.uid ?? '—' })}
            </p>
            <Button variant="outline" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" />
              {t('auth.signOut')}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
