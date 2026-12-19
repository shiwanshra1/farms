'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { todayIST } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { calendarRows, districts } from '@/features/contentViews/contentViews';
import { useLocal } from '@/features/contentViews/useLocal';

/** C12 Risk calendars: when each threat tends to strike, per district; windows open today first. No reads. */
export default function RiskCalendarsPage() {
  const { t } = useTranslation();
  const local = useLocal();
  const [districtId, setDistrictId] = React.useState<string>('all');
  const rows = calendarRows(districtId, todayIST());
  const name = (id: string) => local(districts.find((d) => d.id === id)?.name) || id;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('contentViews.calendarTitle')}</CardTitle>
        <CardDescription>{t('contentViews.calendarBody')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <label className="flex items-center gap-2">
          {t('contentViews.district')}
          <select className="rounded border border-border bg-surface px-2 py-1" value={districtId} onChange={(e) => setDistrictId(e.target.value)} data-testid="cal-district">
            <option value="all">{t('contentViews.all')}</option>
            {[...new Set(rows.map((r) => r.districtId)), ...(districtId === 'all' ? [] : [districtId])].filter((v, i, a) => a.indexOf(v) === i).map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
          </select>
        </label>
        <table className="w-full">
          <thead className="text-left text-ink-muted">
            <tr>
              <th className="py-1">{t('contentViews.district')}</th>
              <th>{t('contentViews.threat')}</th>
              <th>{t('contentViews.window')}</th>
              <th>{t('contentViews.chance')}</th>
              <th>{t('contentViews.source')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.districtId}-${r.threat}-${r.window.from}`} className="border-t border-border" data-testid={`cal-${r.districtId}-${r.threat}`}>
                <td className="py-1">{name(r.districtId)}</td>
                <td>
                  {t(`callList.threat.${r.threat}`)} {r.now ? <Badge variant="danger">{t('contentViews.now')}</Badge> : null}
                </td>
                <td className="font-mono text-xs">
                  {r.window.from} → {r.window.to}
                </td>
                <td>{Math.round(r.annualProbability * 100)}%</td>
                <td className="text-xs">{r.source}</td>
                <td>{r.placeholder ? <Badge variant="todo">{t('contentViews.placeholder')}</Badge> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-ink-muted">{t('contentViews.editNote')}</p>
      </CardContent>
    </Card>
  );
}
