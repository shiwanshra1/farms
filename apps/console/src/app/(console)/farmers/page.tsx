'use client';

import { districts } from '@anvaddya/content';
import { STATES } from '@anvaddya/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, UserPlus } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { listFarmersPage } from '@/features/farmers/api';
import { AddFarmerPanel } from '@/features/farmers/components/AddFarmerPanel';
import { CsvImportPanel } from '@/features/farmers/components/CsvImportPanel';
import { FarmersTable } from '@/features/farmers/components/FarmersTable';
import type { FarmerFilterState } from '@/features/farmers/types';

export default function FarmersPage() {
  const { t, i18n } = useTranslation();
  const { selectedZone, searchQuery } = useConsole();
  const queryClient = useQueryClient();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const [stateId, setStateId] = React.useState('all');
  const [districtId, setDistrictId] = React.useState('all');
  const [village, setVillage] = React.useState('');
  const [lastActive, setLastActive] = React.useState<FarmerFilterState['lastActive']>('all');
  const [page, setPage] = React.useState(0);
  const [panel, setPanel] = React.useState<'none' | 'add' | 'csv'>('none');

  const filters: FarmerFilterState = React.useMemo(
    () => ({
      stateId,
      districtId,
      village,
      lastActive,
      zoneId: selectedZone,
      search: searchQuery,
    }),
    [stateId, districtId, village, lastActive, selectedZone, searchQuery],
  );

  React.useEffect(() => {
    setPage(0);
  }, [filters]);

  const query = useQuery({
    queryKey: ['farmers', filters, page],
    queryFn: () => listFarmersPage(filters, page),
  });

  const refreshList = React.useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['farmers'] });
  }, [queryClient]);

  const items = query.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">{t('pages.farmersTitle')}</h1>
          <p className="text-xs text-ink-muted">{t('pages.farmersBody')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setPanel((p) => (p === 'csv' ? 'none' : 'csv'))}>
            <FileSpreadsheet className="h-4 w-4" />
            <span>{t('farmers.importCsvButton')}</span>
          </Button>
          <Button onClick={() => setPanel((p) => (p === 'add' ? 'none' : 'add'))}>
            <UserPlus className="h-4 w-4" />
            <span>{t('farmers.addButton')}</span>
          </Button>
        </div>
      </div>

      {query.data?.isDemo && (
        <div className="flex items-center gap-2 rounded-md border border-turmeric-300 bg-todo-soft px-3 py-2 text-xs text-todo-fg">
          <Badge variant="todo">Demo</Badge>
          <span>{t('farmers.demoBanner')}</span>
        </div>
      )}

      {panel === 'add' && <AddFarmerPanel onClose={() => setPanel('none')} onSaved={refreshList} />}
      {panel === 'csv' && (
        <CsvImportPanel onClose={() => setPanel('none')} onImported={refreshList} />
      )}

      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.filterState')}</span>
            <select
              value={stateId}
              onChange={(e) => setStateId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
            >
              <option value="all">{t('farmers.allStates')}</option>
              {STATES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.id})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.filterDistrict')}</span>
            <select
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
            >
              <option value="all">{t('farmers.allDistricts')}</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name[lang]} ({d.stateId})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.filterVillage')}</span>
            <Input
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              placeholder={t('farmers.filterVillagePlaceholder')}
            />
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.filterLastActive')}</span>
            <select
              value={lastActive}
              onChange={(e) => setLastActive(e.target.value as FarmerFilterState['lastActive'])}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
            >
              <option value="all">{t('farmers.activeAll')}</option>
              <option value="7d">{t('farmers.active7d')}</option>
              <option value="30d">{t('farmers.active30d')}</option>
              <option value="inactive">{t('farmers.activeInactive')}</option>
            </select>
          </label>
        </CardContent>
      </Card>

      {query.isLoading ? (
        <p className="text-sm text-ink-muted">{t('auth.loadingSession')}</p>
      ) : items.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('farmers.emptyTitle')}</CardTitle>
            <CardDescription>{t('farmers.emptyBody')}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-3">
          <FarmersTable items={items} />
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>{t('farmers.showingCount', { count: items.length, page: page + 1 })}</span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                {t('farmers.prevPage')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!query.data?.hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('farmers.nextPage')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
