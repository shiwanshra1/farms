'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { districts } from '@anvaddya/content';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiBase } from '@/lib/api';
import { canOpenPage } from '@/lib/navigation';
import type { Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import { usePaged } from '@/features/ops/usePaged';
import { createZone, deleteZone, listStaff, listZones, setStaffRole } from '@/features/zonesStaff/api';
import { buildZone, isUid, roleChange, STAFF_ROLES, type StaffRole, type StaffRow, type ZoneRow } from '@/features/zonesStaff/zonesStaff';

const inputCls = 'mt-1 block rounded-md border border-border bg-surface px-2 py-1 text-sm text-ink';

/**
 * C08 Zones and staff (K3), admin only. Zones: name + districts (cells come with the plots map).
 * Staff: role and zones through the Worker, which sets the login's claims. Cost: ≤ 100 zone reads
 * per visit, ≤ 25 user reads per page; every change writes one audit row.
 */
export default function ZonesStaffPage() {
  const { t } = useTranslation();
  const { access } = useConsole();
  const allowed = access.status === 'authorized' && canOpenPage(access.role, 'zones');
  const [zones, setZones] = React.useState<ZoneRow[] | null>(null);
  const [zoneName, setZoneName] = React.useState('');
  const [zoneDistricts, setZoneDistricts] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback((after: Cursor) => listStaff(after), []);
  const staff = usePaged<StaffRow>(allowed ? load : null);
  const [edits, setEdits] = React.useState<Record<string, { role: StaffRole | 'remove'; zones: string[] }>>({});
  const [newUid, setNewUid] = React.useState('');
  const hasApi = !!apiBase();

  const reloadZones = React.useCallback(async () => {
    try {
      setZones((await listZones()) ?? []);
    } catch {
      setError('ops.saveError');
    }
  }, []);
  React.useEffect(() => {
    if (allowed) void reloadZones();
  }, [allowed, reloadZones]);

  if (!allowed) return <p className="text-sm text-ink-muted" data-testid="zones-denied">{t('zonesStaff.adminOnly')}</p>;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch {
      setError('ops.saveError');
    } finally {
      setBusy(false);
    }
  };

  const addZone = () => {
    const z = buildZone(zoneName, zoneDistricts, (zones ?? []).map((x) => x.id));
    if (!z.ok) return setError(z.error);
    void run(async () => {
      await createZone(z.id, z.doc);
      setZoneName('');
      setZoneDistricts([]);
      await reloadZones();
    });
  };

  const editOf = (s: StaffRow) => edits[s.id] ?? { role: (STAFF_ROLES as readonly string[]).includes(s.role) ? (s.role as StaffRole) : 'agent', zones: s.zones };
  const saveRole = (uid: string, e: { role: StaffRole | 'remove'; zones: string[] }) => {
    const r = roleChange(e.role, e.zones);
    if (!r.ok) return setError(r.error);
    void run(async () => {
      await setStaffRole(uid, r.body);
      await staff.reload();
    });
  };

  const zoneChips = (selected: string[], onToggle: (id: string) => void, testPrefix: string) => (
    <div className="flex flex-wrap gap-1">
      {(zones ?? []).map((z) => (
        <Button key={z.id} size="sm" variant={selected.includes(z.id) ? 'default' : 'outline'} onClick={() => onToggle(z.id)} data-testid={`${testPrefix}-${z.id}`}>
          {z.name}
        </Button>
      ))}
    </div>
  );
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-danger" data-testid="zones-error">{t(error)}</p>}
      {!hasApi && <p className="text-xs text-todo-fg">{t('privacy.noApi')}</p>}
      <Card>
        <CardHeader>
          <CardTitle>{t('zonesStaff.zonesTitle')}</CardTitle>
          <CardDescription>{t('zonesStaff.zonesBody')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2 rounded-md border border-border p-3">
            <label className="text-xs text-ink-muted">
              {t('zonesStaff.zoneName')}
              <input className={inputCls} maxLength={80} value={zoneName} onChange={(e) => setZoneName(e.target.value)} data-testid="zone-name" />
            </label>
            <p className="text-xs text-ink-muted">{t('zonesStaff.districts')}</p>
            <div className="flex flex-wrap gap-1">
              {districts.map((d) => (
                <Button key={d.id} size="sm" variant={zoneDistricts.includes(d.id) ? 'default' : 'outline'} onClick={() => setZoneDistricts((l) => toggle(l, d.id))} data-testid={`zone-district-${d.id}`}>
                  {d.name.en}
                </Button>
              ))}
            </div>
            <Button size="sm" disabled={busy} onClick={addZone} data-testid="zone-add">
              {t('zonesStaff.newZone')}
            </Button>
          </div>
          {zones && zones.length === 0 && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
          <ul className="space-y-2">
            {(zones ?? []).map((z) => (
              <li key={z.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2 text-sm" data-testid={`zone-${z.id}`}>
                <span>
                  <span className="font-semibold text-ink">{z.name}</span> <span className="text-xs text-ink-muted">({z.id})</span> · {z.districtIds.join(', ')} · {t('zonesStaff.cells', { count: z.cells.length })}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(t('zonesStaff.deleteConfirm', { name: z.name }))) void run(async () => {
                      await deleteZone(z.id);
                      await reloadZones();
                    });
                  }}
                  data-testid={`zone-delete-${z.id}`}
                >
                  {t('zonesStaff.delete')}
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('zonesStaff.staffTitle')}</CardTitle>
          <CardDescription>{t('zonesStaff.staffBody')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-2 rounded-md border border-border p-3">
            <label className="text-xs text-ink-muted">
              {t('zonesStaff.uid')}
              <input className={inputCls} maxLength={128} value={newUid} onChange={(e) => setNewUid(e.target.value)} data-testid="staff-uid" />
            </label>
            <Button
              size="sm"
              disabled={!hasApi || busy || !isUid(newUid)}
              onClick={() => {
                // New staff start as an agent in the first zone; change role and zones below.
                const r = roleChange('agent', zones?.[0] ? [zones[0].id] : []);
                if (!r.ok) return setError(r.error);
                void run(async () => {
                  await setStaffRole(newUid, r.body);
                  setNewUid('');
                  await staff.reload();
                });
              }}
              data-testid="staff-add"
            >
              {t('zonesStaff.invite')}
            </Button>
            <p className="w-full text-xs text-ink-muted">{t('zonesStaff.inviteHint')}</p>
          </div>
          {!staff.loading && staff.items.length === 0 && <p className="text-sm text-ink-muted">{t('ops.empty')}</p>}
          {staff.items.map((s) => {
            const e = editOf(s);
            const set = (patch: Partial<typeof e>) => setEdits((all) => ({ ...all, [s.id]: { ...e, ...patch } }));
            return (
              <article key={s.id} className="space-y-2 rounded-md border border-border p-3 text-sm" data-testid={`staff-${s.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{s.displayName || s.id}</span>
                  <Badge variant="default">{t(`zonesStaff.role.${s.role}`, { defaultValue: s.role })}</Badge>
                </div>
                <p className="text-xs text-ink-muted break-all">{s.id}</p>
                <div className="flex flex-wrap gap-1">
                  {[...STAFF_ROLES, 'remove' as const].map((r) => (
                    <Button key={r} size="sm" variant={e.role === r ? 'default' : 'outline'} onClick={() => set({ role: r })} data-testid={`staff-${s.id}-role-${r}`}>
                      {t(`zonesStaff.role.${r}`)}
                    </Button>
                  ))}
                </div>
                {(e.role === 'agent' || e.role === 'zone_manager') && zoneChips(e.zones, (id) => set({ zones: toggle(e.zones, id) }), `staff-${s.id}-zone`)}
                <Button size="sm" disabled={!hasApi || busy} onClick={() => saveRole(s.id, e)} data-testid={`staff-${s.id}-save`}>
                  {t('zonesStaff.save')}
                </Button>
              </article>
            );
          })}
          <BoardStatus isDemo={staff.isDemo} loading={staff.loading} error={staff.error} hasMore={!!staff.next} onRetry={() => void staff.reload()} onMore={() => void staff.more()} />
        </CardContent>
      </Card>
    </div>
  );
}
