'use client';

import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { contentSummary } from '@/features/content/summary';

/** C10: the content files in the app bundle and which still need the founder's check. */
export default function ContentPage() {
  const { t } = useTranslation();
  const rows = contentSummary();
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t('contentPage.title')}</CardTitle>
          <CardDescription>{t('contentPage.body')}</CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm" data-testid="content-files">
            <thead>
              <tr className="border-b border-border text-left text-ink-muted">
                <th className="py-2 pr-4 font-medium">{t('contentPage.file')}</th>
                <th className="py-2 pr-4 font-medium">{t('contentPage.records')}</th>
                <th className="py-2 font-medium">{t('contentPage.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-border last:border-0" data-testid={`content-row-${r.key}`}>
                  <td className="py-2 pr-4">{t(`contentPage.files.${r.key}`)}</td>
                  <td className="py-2 pr-4 tabular-nums">{r.records}</td>
                  <td className="py-2">
                    {r.records === 0 ? (
                      <Badge variant="todo">{t('contentPage.empty')}</Badge>
                    ) : r.placeholders ? (
                      <Badge variant="todo">{t('contentPage.needsCheck', { count: r.placeholders })}</Badge>
                    ) : (
                      <Badge>{t('contentPage.verified')}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-ink-muted">{t('contentPage.note')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
