import { escapeHtml, type EmailMessage } from '@anvaddya/server';
import type { ServiceRequest } from '@anvaddya/shared';
import { emailText, fill } from '../i18n/email';

export interface RequestEmailInput {
  id: string;
  req: Pick<ServiceRequest, 'farmerId' | 'type' | 'location' | 'plotId' | 'date' | 'flexible' | 'quantity' | 'details' | 'callPhone' | 'refId' | 'land'>;
  farmer: { name?: string; phone?: string; language?: string } | null;
  plot: { name?: string; areaAcres?: number } | null;
  /** Display names, e.g. "Ballia, Uttar Pradesh". */
  place: string;
  consoleBaseUrl: string;
  from: string;
  to: string;
}

/** The founder's email for one request (PRD §6.4A): HTML and plain text with the same facts. */
export function serviceRequestEmail(i: RequestEmailInput): EmailMessage {
  const t = emailText('en');
  const { req } = i;
  const service = t.types[req.type];
  const name = i.farmer?.name ?? req.farmerId;
  const { lat, lng, accuracyM } = req.location;
  const latLng = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${latLng}`;
  const consoleUrl = `${i.consoleBaseUrl.replace(/\/+$/, '')}/farmers/detail?id=${encodeURIComponent(req.farmerId)}`;
  const q = req.quantity;
  const quantity = [
    q?.hours ? fill(t.hours, { n: q.hours }) : '',
    q?.workers ? fill(t.workers, { n: q.workers }) : '',
    q?.acres ? fill(t.acres, { n: q.acres }) : '',
  ].filter(Boolean);
  const plot = i.plot ? [i.plot.name, i.plot.areaAcres ? fill(t.plotArea, { area: Math.round(i.plot.areaAcres * 100) / 100 }) : ''].filter(Boolean).join(' · ') : '';
  const date = [req.date ?? '', req.flexible ? t.flexible : ''].filter(Boolean).join(' · ');

  const l = req.land;
  const inr = (n: number) => n.toLocaleString('en-IN');
  const landLine = l
    ? [
        l.areaAcres ? fill(t.landArea, { n: l.areaAcres }) : '',
        l.areaMinAcres || l.areaMaxAcres ? fill(t.landAreaRange, { min: l.areaMinAcres ?? '?', max: l.areaMaxAcres ?? '?' }) : '',
        l.priceRs !== undefined ? `${fill(t.landPrice, { n: inr(l.priceRs) })}${l.priceUnit ? ` ${t.priceUnit[l.priceUnit]}` : ''}` : '',
        l.purpose ? fill(t.landPurpose, { v: l.purpose }) : '',
        l.byDate ? fill(t.landBy, { v: l.byDate }) : '',
        l.waterSource ? fill(t.landWater, { v: l.waterSource }) : '',
        l.roadAccess !== undefined ? fill(t.landRoad, { v: l.roadAccess ? 'yes' : 'no' }) : '',
        l.docsReady ? fill(t.landDocs, { v: l.docsReady.replace('_', ' ') }) : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  // [label, text, link?]
  const rows: [string, string, string?][] = [
    [t.requestId, i.id],
    [t.service, service],
    [t.farmer, name],
    [t.phone, req.callPhone, `tel:${req.callPhone}`],
    ...(i.farmer?.phone && i.farmer.phone !== req.callPhone ? [[t.accountPhone, i.farmer.phone, `tel:${i.farmer.phone}`] as [string, string, string]] : []),
    [t.language, i.farmer?.language ?? t.none],
    [t.location, `${latLng} (${fill(t.accuracy, { m: Math.round(accuracyM) })})`, maps],
    [t.plot, plot || t.none],
    [t.district, i.place || t.none],
    [t.date, date || t.none],
    [t.quantity, quantity.join(', ') || t.none],
    ...(req.refId ? [[t.ref, req.refId] as [string, string]] : []),
    ...(landLine ? [[t.land, landLine] as [string, string]] : []),
    ...(req.land?.villageIds?.length ? [[t.landVillages, req.land.villageIds.join(', ')] as [string, string]] : []),
    [t.details, req.details?.trim() || t.none],
  ];

  const subject = fill(t.subject, { service, district: i.place.split(',')[0]?.trim() || t.none, name }).replace(/[\r\n]+/g, ' ');
  const text = [
    t.heading,
    '',
    ...rows.map(([l, v, link]) => `${l}: ${v}${link && !link.startsWith('tel:') ? `\n  ${link}` : ''}`),
    '',
    `${t.openMap}: ${maps}`,
    `${t.console}: ${consoleUrl}`,
    '',
    t.footer,
  ].join('\n');
  const cell = 'padding:6px 12px;border-bottom:1px solid #eee;vertical-align:top';
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;font-size:15px;color:#222">
<h2 style="margin:0 0 12px">${escapeHtml(t.heading)}: ${escapeHtml(service)}</h2>
<table style="border-collapse:collapse">${rows
    .map(
      ([l, v, link]) =>
        `<tr><td style="${cell};color:#666">${escapeHtml(l)}</td><td style="${cell};white-space:pre-wrap">${link ? `<a href="${escapeHtml(link)}">${escapeHtml(v)}</a>` : escapeHtml(v)}</td></tr>`,
    )
    .join('')}</table>
<p style="margin:16px 0"><a href="${escapeHtml(maps)}" style="margin-right:16px">${escapeHtml(t.openMap)}</a> <a href="${escapeHtml(consoleUrl)}">${escapeHtml(t.console)}</a></p>
<p style="color:#666">${escapeHtml(t.footer)}</p>
</body></html>`;
  return { from: i.from, to: [i.to], subject, html, text };
}
