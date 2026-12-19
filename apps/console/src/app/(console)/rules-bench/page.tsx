'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { groupIndian, todayIST, type SoilType, type WaterSource } from '@anvaddya/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { crops, districts, runBench } from '@/features/contentViews/contentViews';
import { useLocal } from '@/features/contentViews/useLocal';

const SOILS: SoilType[] = ['alluvial', 'black', 'red', 'laterite', 'sandy', 'clay', 'loamy', 'saline', 'peaty', 'unknown'];
const WATER: WaterSource[] = ['canal', 'tubewell', 'borewell', 'pond', 'rainfed'];

/**
 * C11 Rules and test bench: run the recommendation engine (baseline rules, bundled content) on a
 * made-up plot and see the ranking and reasons before publishing content. Runs in the browser; no
 * reads, nothing saved. Weights and thresholds are edited in the content files.
 */
export default function RulesBenchPage() {
  const { t } = useTranslation();
  const local = useLocal();
  const [districtId, setDistrictId] = React.useState(districts[0]?.id ?? '');
  const [soil, setSoil] = React.useState<SoilType>('alluvial');
  const [water, setWater] = React.useState<WaterSource[]>(['tubewell']);
  const [flood, setFlood] = React.useState(false);
  const [sowDate, setSowDate] = React.useState(todayIST());
  const [named, setNamed] = React.useState('');
  const [out, setOut] = React.useState<ReturnType<typeof runBench>>(null);
  const cropName = (id: string) => local(crops.find((c) => c.id === id)?.name) || id;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('contentViews.benchTitle')}</CardTitle>
        <CardDescription>{t('contentViews.benchBody')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1">
            {t('contentViews.district')}
            <select className="rounded border border-border bg-surface px-2 py-1" value={districtId} onChange={(e) => setDistrictId(e.target.value)} data-testid="bench-district">
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {local(d.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t('contentViews.soil')}
            <select className="rounded border border-border bg-surface px-2 py-1" value={soil} onChange={(e) => setSoil(e.target.value as SoilType)}>
              {SOILS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t('contentViews.sowDate')}
            <input type="date" className="rounded border border-border bg-surface px-2 py-1" value={sowDate} onChange={(e) => setSowDate(e.target.value)} />
          </label>
          <fieldset className="flex flex-wrap items-center gap-3">
            <legend className="mb-1">{t('contentViews.water')}</legend>
            {WATER.map((w) => (
              <label key={w} className="flex items-center gap-1">
                <input type="checkbox" checked={water.includes(w)} onChange={(e) => setWater((x) => (e.target.checked ? [...x, w] : x.filter((y) => y !== w)))} />
                {w}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={flood} onChange={(e) => setFlood(e.target.checked)} />
            {t('contentViews.floodProne')}
          </label>
          <label className="flex flex-col gap-1">
            {t('contentViews.named')}
            <select className="rounded border border-border bg-surface px-2 py-1" value={named} onChange={(e) => setNamed(e.target.value)}>
              <option value="">—</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {local(c.name)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Button onClick={() => setOut(runBench({ districtId, soilType: soil, waterSources: water, floodProne: flood, sowDate, ...(named ? { named } : {}) }))} data-testid="bench-run">
          {t('contentViews.run')}
        </Button>
        {out ? (
          <>
            <p className="text-xs text-ink-muted">
              {t('contentViews.engine')}: {out.engineVersion}
            </p>
            <table className="w-full">
              <thead className="text-left text-ink-muted">
                <tr>
                  <th className="py-1">#</th>
                  <th>{t('contentViews.crop')}</th>
                  <th>{t('contentViews.score')}</th>
                  <th>{t('contentViews.risk')}</th>
                  <th>{t('contentViews.profit')}</th>
                  <th>{t('contentViews.verdict')}</th>
                  <th>{t('contentViews.reasons')}</th>
                </tr>
              </thead>
              <tbody>
                {out.ranked.map((r, i) => (
                  <tr key={r.variantId} className="border-t border-border align-top" data-testid={`bench-row-${r.cropId}`}>
                    <td className="py-1">{i + 1}</td>
                    <td>
                      {cropName(r.cropId)} <span className="font-mono text-xs text-ink-muted">{r.variantId}</span>
                    </td>
                    <td>{Math.round(r.score)}</td>
                    <td>{r.riskPct}%</td>
                    <td>₹{groupIndian(r.returnPerAcre - r.investmentPerAcre)}</td>
                    <td>
                      <Badge variant={r.verdict === 'recommended' ? 'default' : r.verdict === 'avoid' ? 'danger' : 'todo'}>{r.verdict}</Badge>
                    </td>
                    <td className="font-mono text-xs">{r.reasons.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {out.alternatives.length ? (
              <p>
                {t('contentViews.better')}: {out.alternatives.map((a) => cropName(a.cropId)).join(', ')}
              </p>
            ) : null}
            <p>
              {t('contentViews.combos')}: {out.combos.length} · {t('contentViews.quickCrops')}: {out.quick.map((q) => cropName(q.cropId)).join(', ') || '—'}
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
