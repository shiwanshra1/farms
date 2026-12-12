'use client';

import { districts } from '@anvaddya/content';
import { maskPhone } from '@anvaddya/shared';
import { flexRender } from '@tanstack/react-table';
import {
  getCoreRowModel,
  legacyCreateColumnHelper,
  useLegacyTable,
} from '@tanstack/react-table/legacy';
import { ExternalLink, Smartphone } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toMillis } from '../demoStore';
import type { FarmerListItem } from '../types';

const columnHelper = legacyCreateColumnHelper<FarmerListItem>();

function formatShortDate(val: unknown): string {
  const ms = toMillis(val);
  if (!ms) return '—';
  return new Date(ms).toISOString().slice(0, 10);
}

export function FarmersTable({ items }: { items: FarmerListItem[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const districtName = React.useCallback(
    (districtId: string) => {
      const d = districts.find((x) => x.id === districtId);
      return d ? d.name[lang] : districtId;
    },
    [lang],
  );

  const columns = React.useMemo(
    () => [
      columnHelper.display({
        id: 'name',
        header: () => t('farmers.colName'),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div>
              <div className="font-medium text-ink">{row.name}</div>
              <div className="text-xs text-ink-muted">
                {row.authUid ? t('farmers.linked') : t('farmers.pendingLink')}
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: 'phone',
        header: () => t('farmers.colPhone'),
        cell: (info) => {
          const p = info.row.original.phone;
          return <span className="font-mono text-xs">{p ? maskPhone(p) : '—'}</span>;
        },
      }),
      columnHelper.display({
        id: 'location',
        header: () => t('farmers.colLocation'),
        cell: (info) => {
          const r = info.row.original;
          return (
            <div className="text-xs">
              <div className="font-medium text-ink">
                {r.villageName}, {districtName(r.districtId)}
              </div>
              <div className="text-ink-muted">{r.stateId}</div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: 'channels',
        header: () => t('farmers.colLanguage'),
        cell: (info) => {
          const r = info.row.original;
          return (
            <div className="flex flex-wrap items-center gap-1">
              <Badge variant="outline">{r.language.toUpperCase()}</Badge>
              {r.channels.map((c) => (
                <Badge key={c} variant="secondary">
                  {c}
                </Badge>
              ))}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: 'hasSmartphone',
        header: () => t('farmers.colSmartphone'),
        cell: (info) => (
          <span className="inline-flex items-center gap-1 text-xs">
            <Smartphone className="h-3.5 w-3.5 text-ink-muted" />
            {info.row.original.hasSmartphone ? t('farmers.yes') : t('farmers.no')}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'lastActiveAt',
        header: () => t('farmers.colLastActive'),
        cell: (info) => (
          <span className="text-xs text-ink-muted">
            {formatShortDate(info.row.original.lastActiveAt)}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'hasConsent',
        header: () => t('farmers.colConsent'),
        cell: (info) =>
          info.row.original.hasConsent ? (
            <Badge variant="default">{t('farmers.consentGiven')}</Badge>
          ) : (
            <Badge variant="todo">{t('farmers.consentMissing')}</Badge>
          ),
      }),
      columnHelper.display({
        id: 'actions',
        header: () => t('farmers.colActions'),
        cell: (info) => (
          <Link href={`/farmers/detail?id=${encodeURIComponent(info.row.original.id)}`}>
            <Button variant="outline" size="sm">
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{t('farmers.openProfile')}</span>
            </Button>
          </Link>
        ),
      }),
    ],
    [districtName, t],
  );

  const table = useLegacyTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-border bg-surface-muted text-xs font-semibold text-ink-muted">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => (
                <th key={header.id} className="px-4 py-2.5">
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-border">
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="hover:bg-surface-muted">
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-4 py-2.5 align-middle">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
