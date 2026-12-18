'use client';

import type { AdminMlRes, SeasonOutlook } from '@anvaddya/shared';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { fetchMl, saveOutlook, setActiveModel } from '@/features/ml/api';
import { driftRows, metricPairs, modelCards, outcomeRows, usageTotals } from '@/features/ml/view';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm last:border-0">
      <span className="text-ink-muted">{label}</span>
      <span className="text-ink tabular-nums">{children}</span>
    </div>
  );
}

const ENSO = ['neutral', 'el_nino', 'la_nina'] as const;
const STRENGTH = ['', 'weak', 'moderate', 'strong'] as const;
const IOD = ['neutral', 'positive', 'negative'] as const;
const IMD = ['', 'deficient', 'below_normal', 'normal', 'above_normal', 'excess'] as const;
const selectClass = 'h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-ink';

/** The founder's seasonal outlook entry (C13): wins over the automatic ENSO/IOD while ≤ 3 months old. */
function OutlookForm({
  current,
  canEdit,
  onSaved,
}: {
  current: SeasonOutlook | null;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const today = new Date().toISOString().slice(0, 10);
  const [o, setO] = React.useState({
    enso: current?.enso ?? 'neutral',
    ensoStrength: current?.ensoStrength ?? '',
    iod: current?.iod ?? 'neutral',
    imdMonsoon: current?.imdMonsoon ?? '',
    en: current?.text?.en ?? '',
    hi: current?.text?.hi ?? '',
    asOf: current?.asOf ?? today,
  });
  const [msg, setMsg] = React.useState<string | null>(null);
  const set = (k: keyof typeof o) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setO({ ...o, [k]: e.target.value });
  const save = async (remove = false) => {
    setMsg(null);
    try {
      const entry: SeasonOutlook | null = remove
        ? null
        : {
            enso: o.enso as SeasonOutlook['enso'],
            iod: o.iod as SeasonOutlook['iod'],
            asOf: o.asOf,
            ...(o.ensoStrength
              ? { ensoStrength: o.ensoStrength as NonNullable<SeasonOutlook['ensoStrength']> }
              : {}),
            ...(o.imdMonsoon
              ? { imdMonsoon: o.imdMonsoon as NonNullable<SeasonOutlook['imdMonsoon']> }
              : {}),
            ...(o.en && o.hi ? { text: { en: o.en, hi: o.hi } } : {}),
          };
      await saveOutlook(entry);
      setMsg(t(remove ? 'mlPage.outlookRemoved' : 'mlPage.outlookSaved'));
      onSaved();
    } catch (e) {
      setMsg(t('mlPage.failed', { code: e instanceof Error ? e.message : 'error' }));
    }
  };
  const field = (label: string, el: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-xs text-ink-muted">
      {label}
      {el}
    </label>
  );
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {field(
          t('mlPage.enso'),
          <select className={selectClass} value={o.enso} onChange={set('enso')} disabled={!canEdit}>
            {ENSO.map((v) => (
              <option key={v} value={v}>
                {t(`mlPage.ensoValues.${v}`)}
              </option>
            ))}
          </select>,
        )}
        {field(
          t('mlPage.strength'),
          <select
            className={selectClass}
            value={o.ensoStrength}
            onChange={set('ensoStrength')}
            disabled={!canEdit}
          >
            {STRENGTH.map((v) => (
              <option key={v} value={v}>
                {t(`mlPage.strengthValues.${v || 'none'}`)}
              </option>
            ))}
          </select>,
        )}
        {field(
          t('mlPage.iod'),
          <select className={selectClass} value={o.iod} onChange={set('iod')} disabled={!canEdit}>
            {IOD.map((v) => (
              <option key={v} value={v}>
                {t(`mlPage.iodValues.${v}`)}
              </option>
            ))}
          </select>,
        )}
        {field(
          t('mlPage.imd'),
          <select
            className={selectClass}
            value={o.imdMonsoon}
            onChange={set('imdMonsoon')}
            disabled={!canEdit}
          >
            {IMD.map((v) => (
              <option key={v} value={v}>
                {t(`mlPage.imdValues.${v || 'none'}`)}
              </option>
            ))}
          </select>,
        )}
        {field(
          t('mlPage.asOf'),
          <Input type="date" value={o.asOf} onChange={set('asOf')} disabled={!canEdit} />,
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field(
          t('mlPage.textEn'),
          <Input value={o.en} maxLength={300} onChange={set('en')} disabled={!canEdit} />,
        )}
        {field(
          t('mlPage.textHi'),
          <Input value={o.hi} maxLength={300} onChange={set('hi')} disabled={!canEdit} />,
        )}
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void save()}>
            <CheckCircle2 className="h-4 w-4" />
            {t('mlPage.saveOutlook')}
          </Button>
          {current && (
            <Button size="sm" variant="outline" onClick={() => void save(true)}>
              <RotateCcw className="h-4 w-4" />
              {t('mlPage.removeOutlook')}
            </Button>
          )}
        </div>
      )}
      {msg && <p className="text-sm text-ink-muted">{msg}</p>}
    </div>
  );
}

/** K1 ML and data: one Worker call to load; approvals are admin-only and audited. No farmer data. */
export default function MlPage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const isAdmin = access.status === 'authorized' && access.role === 'admin';
  const [data, setData] = React.useState<AdminMlRes | null | undefined>(undefined);
  const [error, setError] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(false);
    try {
      setData(await fetchMl());
    } catch {
      setError(true);
    }
  }, []);
  React.useEffect(() => {
    void load();
  }, [load]);

  const change = async (model: string, modelVersion: string | null) => {
    const question = modelVersion
      ? t('mlPage.confirmLive', { version: modelVersion })
      : t('mlPage.confirmBaseline', { model });
    if (!window.confirm(question)) return;
    setBusy(true);
    setMsg(null);
    try {
      await setActiveModel({ model: model as never, modelVersion });
      setMsg(
        modelVersion
          ? t('mlPage.madeLive', { version: modelVersion })
          : t('mlPage.backToBaseline', { model }),
      );
      await load();
    } catch (e) {
      setMsg(t('mlPage.failed', { code: e instanceof Error ? e.message : 'error' }));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-sm text-danger">{t('mlPage.loadError')}</p>;
  if (data === undefined)
    return <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>;
  if (data === null) return <p className="text-sm text-ink-muted">{t('mlPage.noApi')}</p>;
  const none = t('mlPage.none');
  const d = data.data;
  const usage = usageTotals(data);
  return (
    <div className="space-y-6" data-testid="ml-page">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>{t('mlPage.title')}</CardTitle>
            <CardDescription>{t(isAdmin ? 'mlPage.body' : 'mlPage.bodyReadOnly')}</CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            {t('mlPage.refresh')}
          </Button>
        </CardHeader>
        <CardContent className="space-y-6">
          {msg && <p className="text-sm text-ink">{msg}</p>}
          {modelCards(data).map((card) => (
            <section key={card.model} className="rounded-md border border-border p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  {t(`mlPage.models.${card.model}` as never)}
                </h3>
                <span className="flex items-center gap-2 text-sm">
                  {t('mlPage.answering')}
                  <Badge variant={card.active ? 'default' : 'secondary'}>
                    {card.active ?? `${card.baseline} (${t('mlPage.baseline')})`}
                  </Badge>
                </span>
              </div>
              {card.versions.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('mlPage.noVersions')}</p>
              ) : (
                <ul className="space-y-3">
                  {card.versions.map((v) => (
                    <li key={v.entry.modelVersion} className="rounded-md bg-surface-muted p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-medium text-ink">
                          {v.entry.modelVersion}
                          {v.live && <Badge>{t('mlPage.live')}</Badge>}
                          <Badge
                            variant={
                              v.verdict === 'beats'
                                ? 'default'
                                : v.verdict === 'not_better'
                                  ? 'danger'
                                  : 'outline'
                            }
                          >
                            {t(`mlPage.verdict.${v.verdict}`)}
                          </Badge>
                        </span>
                        {isAdmin &&
                          (v.live ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void change(card.model, null)}
                            >
                              <RotateCcw className="h-4 w-4" />
                              {t('mlPage.useBaseline')}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => void change(card.model, v.entry.modelVersion)}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {t('mlPage.makeLive')}
                            </Button>
                          ))}
                      </div>
                      <div className="mt-2">
                        {metricPairs(v.entry.metrics).map((p) => (
                          <Row key={p.key} label={t(`mlPage.metric.${p.key}`)}>
                            {p.baseline
                              ? t('mlPage.vsBaseline', { model: p.model, baseline: p.baseline })
                              : p.model}
                          </Row>
                        ))}
                        <Row label={t('mlPage.trained')}>
                          {v.entry.trainedAt.slice(0, 10)} · {v.entry.dataVersion}
                        </Row>
                        <Row label={t('mlPage.size')}>
                          {t('mlPage.sizeValue', {
                            kib: Math.round(v.entry.bytes / 1024),
                            nodes: v.entry.nodes.toLocaleString('en-IN'),
                          })}
                          {v.entry.serverOnly ? ` · ${t('mlPage.serverOnly')}` : ''}
                        </Row>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('mlPage.dataTitle')}</CardTitle>
          <CardDescription>{t('mlPage.dataBody')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Row label={t('mlPage.cells')}>
            {d.cellFeatures
              ? t('mlPage.rowsAsOf', {
                  rows: d.cellFeatures.rows.toLocaleString('en-IN'),
                  when: d.cellFeatures.builtAt ?? none,
                })
              : t('mlPage.notLoaded')}
          </Row>
          <Row label={t('mlPage.districtStats')}>
            {d.districtCropStats
              ? t('mlPage.rowsAsOf', {
                  rows: d.districtCropStats.rows.toLocaleString('en-IN'),
                  when: d.districtCropStats.lastYear ?? none,
                })
              : t('mlPage.notLoaded')}
          </Row>
          <Row label={t('mlPage.outlookHistory')}>
            {d.outlookHistory
              ? t('mlPage.rowsAsOf', {
                  rows: d.outlookHistory.rows.toLocaleString('en-IN'),
                  when: d.outlookHistory.lastMonth ?? none,
                })
              : t('mlPage.notLoaded')}
          </Row>
          <h4 className="mb-1 mt-4 text-sm font-semibold text-ink">{t('mlPage.usageTitle')}</h4>
          {usage.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('mlPage.noUsage')}</p>
          ) : (
            usage.map((u) => (
              <Row key={`${u.model}|${u.modelVersion}`} label={`${u.model} · ${u.modelVersion}`}>
                {t('mlPage.usageValue', {
                  predictions: u.predictions,
                  baseline: u.baselineUsed,
                  missing: u.missingPerPrediction,
                })}
              </Row>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('mlPage.monitorTitle')}</CardTitle>
          <CardDescription>
            {data.drift
              ? t('mlPage.monitorBody', { date: data.drift.computedAt })
              : t('mlPage.monitorNever')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {driftRows(data).length === 0 ? (
            <p className="text-sm text-ink-muted">{t('mlPage.noDrift')}</p>
          ) : (
            driftRows(data).map((d) => (
              <Row
                key={d.model}
                label={`${t(`mlPage.models.${d.model}` as never)} · ${d.modelVersion}`}
              >
                <span
                  className="flex flex-wrap items-center justify-end gap-2"
                  data-testid={`drift-${d.model}`}
                >
                  <Badge variant={d.flagged ? 'danger' : 'default'}>
                    {t(d.flagged ? 'mlPage.driftFlagged' : 'mlPage.driftOk')}
                  </Badge>
                  {t('mlPage.driftRows', { rows: d.rows })}
                  {d.top.length > 0 &&
                    ` · ${d.top.map((f) => `${f.feature} ${f.psi.toFixed(2)}`).join(', ')}`}
                </span>
              </Row>
            ))
          )}
          <h4 className="mb-1 mt-4 text-sm font-semibold text-ink">{t('mlPage.outcomesTitle')}</h4>
          {outcomeRows(data).length === 0 ? (
            <p className="text-sm text-ink-muted">{t('mlPage.noOutcomes')}</p>
          ) : (
            outcomeRows(data).map((o) => (
              <Row key={`${o.model}|${o.modelVersion}`} label={`${o.model} · ${o.modelVersion}`}>
                <span className="flex flex-wrap items-center justify-end gap-2">
                  {o.coveragePct !== null && (
                    <Badge variant={o.onTarget ? 'default' : 'danger'}>
                      {t('mlPage.coverage', { pct: o.coveragePct })}
                    </Badge>
                  )}
                  {t('mlPage.outcomeValue', { harvests: o.harvests, err: o.meanAbsError ?? '—' })}
                  {o.feedbackTotal > 0 && ` · ${t('mlPage.feedbackValue', o.feedback)}`}
                </span>
              </Row>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('mlPage.outlookTitle')}</CardTitle>
          <CardDescription>
            {t('mlPage.outlookBody')}{' '}
            {data.outlookAuto
              ? t('mlPage.outlookAuto', {
                  month: data.outlookAuto.month,
                  enso: data.outlookAuto.enso ?? none,
                  oni: data.outlookAuto.oni ?? none,
                  iod: data.outlookAuto.iod ?? none,
                })
              : t('mlPage.outlookAutoNone')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OutlookForm
            key={data.outlook?.asOf ?? 'none'}
            current={data.outlook}
            canEdit={isAdmin}
            onSaved={() => void load()}
          />
        </CardContent>
      </Card>
    </div>
  );
}
