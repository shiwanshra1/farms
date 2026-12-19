'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cropRows } from '@/features/contentViews/contentViews';
import { useLocal } from '@/features/contentViews/useLocal';

/** C09 Crop library: every crop in the content files with tolerances, soils, spacing and variants. No reads. */
export default function CropLibraryPage() {
  const { t } = useTranslation();
  const local = useLocal();
  const rows = cropRows();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('contentViews.cropsTitle')}</CardTitle>
        <CardDescription>{t('contentViews.cropsBody', { count: rows.length })}</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-ink-muted">
            <tr>
              <th className="py-1">{t('contentViews.crop')}</th>
              <th>{t('contentViews.water')}</th>
              <th>{t('contentViews.tolerance')}</th>
              <th>{t('contentViews.soils')}</th>
              <th>{t('contentViews.spacing')}</th>
              <th>{t('contentViews.variants')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ crop: c, variants, regions, placeholder }) => (
              <tr key={c.id} className="border-t border-border align-top" data-testid={`crop-${c.id}`}>
                <td className="py-1">
                  <span className="font-medium">{local(c.name)}</span> <span className="font-mono text-xs text-ink-muted">{c.id}</span>
                  {c.shortCycle ? <Badge variant="weather" className="ml-1">{t('contentViews.quick')}</Badge> : null}
                </td>
                <td>{t(`contentViews.level.${c.waterNeed}`)}</td>
                <td className="text-xs">
                  {t('contentViews.flood')}: {t(`contentViews.level.${c.floodTolerance}`)} · {t('contentViews.heat')}: {t(`contentViews.level.${c.heatTolerance}`)} · {t('contentViews.frost')}: {t(`contentViews.level.${c.frostTolerance}`)}
                </td>
                <td className="text-xs">{c.soils.join(', ')}</td>
                <td className="text-xs">{c.spacingM ? `${c.spacingM.row} × ${c.spacingM.plant} m` : '—'}</td>
                <td>
                  <Link className="text-primary underline" href={`/care-plans?crop=${c.id}`}>
                    {variants}
                  </Link>{' '}
                  <span className="text-xs text-ink-muted">{regions.join(', ')}</span>
                </td>
                <td>{placeholder ? <Badge variant="todo">{t('contentViews.placeholder')}</Badge> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-ink-muted">{t('contentViews.editNote')}</p>
      </CardContent>
    </Card>
  );
}
