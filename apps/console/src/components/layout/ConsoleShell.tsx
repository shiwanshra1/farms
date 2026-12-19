'use client';

import {
  CalendarCheck,
  ClipboardList,
  Handshake,
  IndianRupee,
  Activity,
  BrainCircuit,
  CheckSquare,
  Clock,
  FileText,
  Inbox,
  Languages,
  LayoutDashboard,
  LogOut,
  MapPin,
  Search,
  Sprout,
  MapPinned,
  ScrollText,
  ShieldCheck,
  Users,
  LifeBuoy,
  PhoneCall,
  ShoppingBasket,
  Landmark,
  Umbrella,
  ListChecks,
  FlaskConical,
  CalendarRange,
  CloudSunRain,
  Store,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LATER_NAV_ITEMS, PHASE1_NAV_ITEMS, canOpenPage } from '@/lib/navigation';
import { cn } from '@/lib/utils';

const PHASE1_ICONS = {
  dashboard: LayoutDashboard,
  approvals: CheckSquare,
  farmers: Users,
  requests: Inbox,
  bookings: CalendarCheck,
  partners: Handshake,
  rateCards: IndianRupee,
  setupPipeline: ClipboardList,
  content: FileText,
  health: Activity,
  ml: BrainCircuit,
  privacy: ShieldCheck,
  audit: ScrollText,
  zones: MapPinned,
  support: LifeBuoy,
  callList: PhoneCall,
  marketplace: ShoppingBasket,
  schemesDesk: Landmark,
  insuranceDesk: Umbrella,
  cropLibrary: Sprout,
  carePlans: ListChecks,
  rulesBench: FlaskConical,
  riskCalendars: CalendarRange,
  weatherCentre: CloudSunRain,
  buyers: Store,
  translations: Languages,
} as const;

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useTranslation();
  const {
    access,
    lang,
    setLang,
    selectedZone,
    setSelectedZone,
    searchQuery,
    setSearchQuery,
    signOut,
  } = useConsole();

  const authorized = access.status === 'authorized' ? access : null;
  const zones = authorized?.zones ?? [];

  return (
    <div className="flex min-h-screen bg-background text-ink">
      <aside className="flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
        <div className="flex items-center gap-2.5 border-b border-sidebar-border px-4 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Sprout className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-sidebar-foreground">
              {t('brand.name')}
            </div>
            <div className="truncate text-xs text-ink-muted">{t('brand.subtitle')}</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('nav.phase1Group')}
          </div>
          <ul className="space-y-1">
            {PHASE1_NAV_ITEMS.filter((item) => !authorized || canOpenPage(authorized.role, item.id)).map((item) => {
              const Icon = PHASE1_ICONS[item.id as keyof typeof PHASE1_ICONS] ?? LayoutDashboard;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                        : 'text-sidebar-foreground hover:bg-surface-sunken',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t(`nav.${item.titleKey}`)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mb-2 mt-6 px-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('nav.laterGroup')}
          </div>
          <ul className="space-y-1">
            {LATER_NAV_ITEMS.map((item) => {
              const href = `/coming-soon/${item.slug}`;
              const active = pathname === href;
              return (
                <li key={item.slug}>
                  <Link
                    href={href}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors',
                      active
                        ? 'bg-surface-sunken text-ink'
                        : 'text-ink-muted opacity-75 hover:bg-surface-sunken hover:opacity-100',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{t(`nav.${item.titleKey}`)}</span>
                    </span>
                    <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[11px]">
                      {t('nav.soonBadge')}
                    </Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-6 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <MapPin className="h-3.5 w-3.5" />
              <span>{t('header.zoneLabel')}</span>
              <select
                aria-label={t('header.zoneLabel')}
                value={selectedZone}
                onChange={(e) => setSelectedZone(e.target.value)}
                className="h-8 rounded-md border border-input bg-surface px-2 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="all">{t('header.allZones')}</option>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </label>

            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-subtle" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('header.searchPlaceholder')}
                className="h-8 pl-8"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              aria-label={t('header.languageLabel')}
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{lang === 'en' ? 'हिन्दी' : 'English'}</span>
            </Button>

            {authorized && (
              <div className="flex items-center gap-2 border-l border-border pl-3">
                <Badge variant="default">
                  {authorized.role === 'admin' ? t('auth.roleAdmin') : t('auth.roleZoneManager')}
                </Badge>
                <span className="hidden text-xs text-ink-muted sm:inline">
                  {authorized.displayName ?? authorized.email ?? authorized.uid}
                </span>
                <Button variant="ghost" size="sm" onClick={() => void signOut()}>
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('auth.signOut')}</span>
                </Button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
