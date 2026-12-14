'use client';

import { crops, districts } from '@anvaddya/content';
import { SERVICE_REQUEST_STATUSES, formatArea, formatINR } from '@anvaddya/shared';
import type { Farmer360Bundle, ServiceRequestStatus } from '../types';
import { ArrowLeft, MapPin } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { getFarmer360, updateServiceRequestStatus } from '../api';
import { PrivacyCard } from './PrivacyCard';
import { toMillis } from '../demoStore';

function formatDateTime(val: unknown): string {
  const ms = toMillis(val);
  return ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '—';
}

export function FarmerDetailView({ farmerId }: { farmerId: string }) {
  const { t, i18n } = useTranslation();
  const { access } = useConsole();
  const isAdmin = access.status === 'authorized' && access.role === 'admin';
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const [bundle, setBundle] = React.useState<Farmer360Bundle | null>(null);
  const [isDemo, setIsDemo] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!farmerId) {
      setBundle(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getFarmer360(farmerId);
      setBundle(res.bundle);
      setIsDemo(res.isDemo);
    } finally {
      setLoading(false);
    }
  }, [farmerId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = async (requestId: string, nextStatus: ServiceRequestStatus) => {
    if (!bundle) return;
    setUpdatingId(requestId);
    try {
      await updateServiceRequestStatus(bundle.farmer.id, requestId, nextStatus);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              serviceRequests: prev.serviceRequests.map((sr) =>
                sr.id === requestId ? { ...sr, status: nextStatus } : sr,
              ),
            }
          : null,
      );
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>;
  }

  if (!bundle) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('pages.farmerDetailTitle')}</CardTitle>
          <CardDescription>{t('farmers.noRecords')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/farmers">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" />
              <span>{t('farmers.backToList')}</span>
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const f = bundle.farmer;
  const distName = districts.find((d) => d.id === f.districtId)?.name[lang] ?? f.districtId;
  const cropName = (cropId: string) => crops.find((c) => c.id === cropId)?.name[lang] ?? cropId;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/farmers">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              <span>{t('farmers.backToList')}</span>
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-ink">{f.name}</h1>
            <p className="text-xs text-ink-muted">
              {f.villageName}, {distName} ({f.stateId}) · {f.phone ?? '—'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isDemo && <Badge variant="todo">Demo mode</Badge>}
          <Badge variant={f.authUid ? 'default' : 'secondary'}>
            {f.authUid ? t('farmers.linked') : t('farmers.pendingLink')}
          </Badge>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.profileSection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            <div>
              ID: <span className="font-mono text-xs">{f.farmerId}</span>
            </div>
            <div>
              {t('farmers.fieldLanguage')}: {f.language.toUpperCase()}
            </div>
            <div>
              {t('farmers.fieldChannels')}: {f.channels.join(', ')}
            </div>
            <div>
              {t('farmers.colSmartphone')}: {f.hasSmartphone ? t('farmers.yes') : t('farmers.no')}
            </div>
            <div>
              {t('farmers.colLastActive')}: {formatDateTime(f.lastActiveAt)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.consentsSection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {bundle.consents.length === 0 ? (
              <p className="text-ink-muted">{t('farmers.noRecords')}</p>
            ) : (
              bundle.consents.map((c) => (
                <div key={c.id} className="rounded-md border border-border p-2.5">
                  <div className="flex items-center justify-between font-medium text-ink">
                    <span>
                      {c.method} · {c.noticeVersion}
                    </span>
                    <span>{formatDateTime(c.at)}</span>
                  </div>
                  <div className="mt-1 text-ink-muted">Purposes: {c.purposes.join(', ')}</div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.plotsSection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {bundle.plots.length === 0 ? (
              <p className="text-ink-muted">{t('farmers.noRecords')}</p>
            ) : (
              bundle.plots.map((p) => (
                <div key={p.id} className="rounded-md border border-border p-2.5">
                  <div className="flex items-center justify-between font-medium text-ink">
                    <span>{p.name}</span>
                    <span>
                      {formatArea(p.areaAcres, { value: p.areaLocal, label: p.localUnit })}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-ink-muted">
                    <span>
                      Soil: {p.soilType} ({p.soilSource})
                    </span>
                    <span>· Water: {p.waterSources.join(', ')}</span>
                    {p.floodProne && <Badge variant="danger">Flood-prone</Badge>}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.cropPlansSection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {bundle.cropPlans.length === 0 ? (
              <p className="text-ink-muted">{t('farmers.noRecords')}</p>
            ) : (
              bundle.cropPlans.map((cp) => (
                <div
                  key={cp.id}
                  className="flex items-center justify-between rounded-md border border-border p-2.5"
                >
                  <div>
                    <div className="font-medium text-ink">{cropName(cp.cropId)}</div>
                    <div className="text-ink-muted">
                      Sow: {cp.sowDate} · {cp.areaAcres} acre
                    </div>
                  </div>
                  <Badge variant="default">{cp.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.recommendationsSection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {bundle.recommendations.length === 0 ? (
              <p className="text-ink-muted">{t('farmers.noRecords')}</p>
            ) : (
              bundle.recommendations.map((rec) => (
                <div key={rec.id} className="rounded-md border border-border p-2.5">
                  <div className="flex items-center justify-between font-medium text-ink">
                    <span>Sow target: {rec.targetSowDate}</span>
                    <Badge variant={rec.status === 'approved' ? 'default' : 'todo'}>
                      {rec.status}
                    </Badge>
                  </div>
                  {rec.ranked[0] && (
                    <div className="mt-1 text-ink-muted">
                      Top: {cropName(rec.ranked[0].cropId)} · Score {rec.ranked[0].score} ·{' '}
                      {formatINR(rec.ranked[0].investmentPerAcre)}/ac
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.serviceRequestsSection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {bundle.serviceRequests.length === 0 ? (
              <p className="text-ink-muted">{t('farmers.noRecords')}</p>
            ) : (
              bundle.serviceRequests.map((sr) => (
                <div key={sr.id} className="rounded-md border border-border p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium text-ink">
                      {t(`requestTypes.${sr.type}`)} · {sr.date ?? t('requests.flexible')}
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`https://maps.google.com/?q=${sr.location.lat},${sr.location.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-weather underline"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>{t('farmers.openMaps')}</span>
                      </a>
                      <select
                        aria-label={`Status for ${sr.id}`}
                        value={sr.status}
                        disabled={updatingId === sr.id}
                        onChange={(e) =>
                          void handleStatusChange(sr.id, e.target.value as ServiceRequestStatus)
                        }
                        className="h-7 rounded-md border border-input bg-surface px-2 text-xs text-ink"
                      >
                        {SERVICE_REQUEST_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {t(`requestStatus.${st}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {sr.details && <p className="mt-1 text-ink-muted">{sr.details}</p>}
                </div>
              ))
            )}
          </CardContent>
        </Card>
        {isAdmin && !isDemo && <PrivacyCard farmerId={bundle.farmer.id} />}
      </div>
    </div>
  );
}
