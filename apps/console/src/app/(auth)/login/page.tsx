'use client';

import { AlertTriangle, Languages, LogIn, LogOut, ShieldAlert, Sprout } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function LoginPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    access,
    firebaseConfigured,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
    lang,
    setLang,
  } = useConsole();

  React.useEffect(() => {
    if (access.status === 'authorized') {
      router.replace('/dashboard');
    }
  }, [access.status, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6">
      <div className="mb-4 flex w-full max-w-md justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
          aria-label={t('header.languageLabel')}
        >
          <Languages className="h-3.5 w-3.5" />
          <span>{lang === 'en' ? 'हिन्दी' : 'English'}</span>
        </Button>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-semibold text-ink">{t('brand.name')}</div>
              <div className="text-xs text-ink-muted">{t('brand.subtitle')}</div>
            </div>
          </div>
          <CardTitle>{t('auth.signInHeading')}</CardTitle>
          <CardDescription>{t('auth.signInBody')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {!firebaseConfigured && (
            <div className="flex items-start gap-2.5 rounded-md border border-turmeric-300 bg-todo-soft p-3 text-xs text-todo-fg">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">{t('auth.missingConfigTitle')}</div>
                <p className="mt-0.5 text-ink-muted">{t('auth.missingConfigBody')}</p>
              </div>
            </div>
          )}

          {access.status === 'no_access' ? (
            <div className="space-y-3 rounded-md border border-danger-100 bg-danger-soft p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-danger">
                <ShieldAlert className="h-4 w-4" />
                <span>{t('auth.noAccessTitle')}</span>
              </div>
              <p className="text-xs text-ink">
                {t('auth.noAccessBody', {
                  email: access.email ?? '—',
                  role: access.role ?? t('auth.roleUnknown'),
                })}
              </p>
              <Button variant="outline" size="sm" onClick={() => void signOut()}>
                <LogOut className="h-4 w-4" />
                <span>{t('auth.signOut')}</span>
              </Button>
            </div>
          ) : (
            <Button
              size="lg"
              className="w-full"
              disabled={!firebaseConfigured || signingIn || access.status === 'loading'}
              onClick={() => void signInWithGoogle()}
            >
              <LogIn className="h-4 w-4" />
              <span>{signingIn ? t('auth.signingIn') : t('auth.continueGoogle')}</span>
            </Button>
          )}

          {authError && (
            <p className="text-xs font-medium text-danger" role="alert">
              {t(`auth.${authError}`)}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
