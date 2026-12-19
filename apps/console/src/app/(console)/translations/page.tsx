'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { as_, en, gu, hi, kn, ml, mr, pa, te } from '@anvaddya/i18n';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { consoleEn } from '@/i18n/en';
import { consoleHi } from '@/i18n/hi';
import { compare, type Pack } from '@/features/translations/translations';

/**
 * C24 Translations: the missing-key report for the shared packs (every language) and the console's
 * own pack, built from the strings in this build. No reads. The app's own packs are checked by its
 * tests (pa/gu fall back to Hindi screen by screen).
 */
export default function TranslationsPage() {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState<string | null>(null);
  const reports = [
    { pack: t('translationsPage.common'), r: [compare('hi', en as Pack, hi as Pack), compare('mr', en as Pack, mr as Pack), compare('pa', en as Pack, pa as Pack), compare('gu', en as Pack, gu as Pack), compare('te', en as Pack, te as Pack), compare('kn', en as Pack, kn as Pack), compare('ml', en as Pack, ml as Pack), compare('as', en as Pack, as_ as Pack)] },
    { pack: t('translationsPage.console'), r: [compare('hi', consoleEn as Pack, consoleHi as Pack)] },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('translationsPage.title')}</CardTitle>
        <CardDescription>{t('translationsPage.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {reports.map(({ pack, r }) => (
          <div key={pack}>
            <h3 className="mb-1 font-semibold">{pack}</h3>
            <table className="w-full">
              <thead className="text-left text-ink-muted">
                <tr>
                  <th className="py-1">{t('translationsPage.lang')}</th>
                  <th>{t('translationsPage.keys')}</th>
                  <th>{t('translationsPage.missing')}</th>
                  <th>{t('translationsPage.extra')}</th>
                  <th>{t('translationsPage.same')}</th>
                </tr>
              </thead>
              <tbody>
                {r.map((x) => {
                  const id = `${pack}-${x.lang}`;
                  return (
                    <React.Fragment key={id}>
                      <tr className="cursor-pointer border-t border-border" onClick={() => setOpen(open === id ? null : id)} data-testid={`tr-${x.lang}`}>
                        <td className="py-1 font-mono">{x.lang}</td>
                        <td>{x.total}</td>
                        <td>{x.missing.length ? <Badge variant="danger">{x.missing.length}</Badge> : <Badge variant="default">0</Badge>}</td>
                        <td>{x.extra.length}</td>
                        <td>{x.same.length}</td>
                      </tr>
                      {open === id ? (
                        <tr>
                          <td colSpan={5} className="whitespace-pre-wrap bg-surface-sunken p-2 font-mono text-xs">
                            {[...x.missing.map((k) => `− ${k}`), ...x.extra.map((k) => `+ ${k}`), ...x.same.map((k) => `= ${k}`)].join('\n') || t('translationsPage.clean')}
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
