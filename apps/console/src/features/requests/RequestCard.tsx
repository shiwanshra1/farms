'use client';

import { SERVICE_REQUEST_STATUSES, formatINR } from '@anvaddya/shared';
import { MapPin, Phone, User } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { toMillis } from '../farmers/demoStore';
import type { ServiceRequestStatus } from '../farmers/types';
import { groupOf, type InboxRequest } from './filter';

const when = (v: unknown) => {
  const ms = toMillis(v);
  return ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '—';
};

function LandLines({ r }: { r: InboxRequest }) {
  const { t } = useTranslation();
  const l = r.land;
  if (!l) return null;
  const unit = l.priceUnit === 'per_acre' ? t('requests.land.pricePerAcre') : l.priceUnit === 'per_acre_year' ? t('requests.land.pricePerAcreYear') : t('requests.land.priceTotal');
  const yn = (b: boolean) => (b ? t('requests.land.yes') : t('requests.land.no'));
  const lines = [
    l.areaAcres !== undefined && t('requests.land.area', { value: l.areaAcres }),
    (l.areaMinAcres !== undefined || l.areaMaxAcres !== undefined) && t('requests.land.areaRange', { min: l.areaMinAcres ?? '?', max: l.areaMaxAcres ?? '?' }),
    l.priceRs !== undefined && t('requests.land.price', { value: `${formatINR(l.priceRs)} ${unit}` }),
    l.villageIds?.length && t('requests.land.villages', { value: l.villageIds.join(', ') }),
    l.purpose && t('requests.land.purpose', { value: l.purpose }),
    l.byDate && t('requests.land.byDate', { value: l.byDate }),
    l.waterSource && t('requests.land.water', { value: l.waterSource }),
    l.roadAccess !== undefined && t('requests.land.road', { value: yn(l.roadAccess) }),
    l.docsReady && t('requests.land.docs', { value: l.docsReady }),
  ].filter((x): x is string => typeof x === 'string');
  return lines.length ? <p className="mt-1 text-ink-muted">{lines.join(' · ')}</p> : null;
}

/** C11: one request in the inbox, with call, map, farmer page and a status picker. */
export function RequestCard({
  r,
  busy,
  onStatus,
}: {
  r: InboxRequest;
  busy: boolean;
  onStatus: (r: InboxRequest, s: ServiceRequestStatus) => void;
}) {
  const { t } = useTranslation();
  const group = groupOf(r.type);
  return (
    <div className="rounded-md border border-border p-3 text-sm" data-testid={`request-${r.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 font-medium text-ink">
            {t(`requestTypes.${r.type}`)}
            <Badge variant={group === 'privacy' ? 'danger' : group === 'land' ? 'weather' : 'secondary'}>
              {t(`requests.group${group === 'land' ? 'Land' : group === 'privacy' ? 'Privacy' : 'Services'}`)}
            </Badge>
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">
            {t('requests.sentOn')}: {when(r.createdAt)} · {r.date ? `${t('requests.when')}: ${r.date}` : t('requests.flexible')}
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          {t('requests.statusFor')}
          <select
            aria-label={`${t('requests.statusFor')} ${r.id}`}
            value={r.status}
            disabled={busy}
            onChange={(e) => onStatus(r, e.target.value as ServiceRequestStatus)}
            className="h-9 rounded-md border border-input bg-surface px-2 text-sm text-ink"
          >
            {SERVICE_REQUEST_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t(`requestStatus.${st}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {r.details && <p className="mt-1 text-ink">{r.details}</p>}
      <LandLines r={r} />
      <div className="mt-2 flex flex-wrap gap-4 text-xs">
        <a href={`tel:${r.callPhone}`} className="inline-flex items-center gap-1 text-primary underline">
          <Phone className="h-3.5 w-3.5" />
          {t('requests.call')} {r.callPhone}
        </a>
        <a
          href={`https://www.openstreetmap.org/?mlat=${r.location.lat}&mlon=${r.location.lng}#map=16/${r.location.lat}/${r.location.lng}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-weather underline"
        >
          <MapPin className="h-3.5 w-3.5" />
          {t('farmers.openMaps')}
        </a>
        <Link href={`/farmers/detail?id=${encodeURIComponent(r.farmerId)}`} className="inline-flex items-center gap-1 text-ink underline">
          <User className="h-3.5 w-3.5" />
          {t('requests.farmer')}
        </Link>
      </div>
    </div>
  );
}
