import { cellToLatLng } from 'h3-js';
import { eventSeverity, fetchMetForecast, playbookSteps, stageSensitivity, threatWindows, type Firestore, type ThreatWindow } from '@anvaddya/server';
import { SCHEMA_VERSION, cropDay, path, scanForecast, stageForDay, type CropPlan, type DaySummary, type Plot, type RiskEvent } from '@anvaddya/shared';
import type { Env } from '../env';
import { d1Remaining, recordD1Writes, rowsWritten } from '../lib/d1Budget';
import { CONTENT_BUNDLE_KEY, fullBundle, type FullBundle } from '../content/bundle';
import { firestore } from '../lib/firebase';
import { THREAT_TITLE } from '../i18n/risk';
import { istToday } from './mandiImport';

/**
 * B8 weatherScan (TRD §9, §10.2): every 5 minutes, the next cells from a KV cursor. Free-plan
 * budget per run: ≤ 50 subrequests and 10 ms CPU, so at most CELLS_PER_RUN cells, and cells
 * whose forecast has not expired are skipped without a request.
 */
export const CELLS_PER_RUN = 10;
/** Cell centres (not plot coordinates): `[{ cell, lat, lon }]`. Rebuilt daily from the plots. */
export const ACTIVE_CELLS_KEY = 'weather:cells:v1';
export const CURSOR_KEY = 'cursor:weatherScan';
const metaKey = (cell: string) => `weather:meta:${cell}`;
/** The open (draft or approved) event of a threat in a cell, until its window has passed. */
export const openEventKey = (cell: string, threat: string) => `risk:open:${cell}:${threat}`;

export interface ActiveCell {
  cell: string;
  lat: number;
  lon: number;
}

async function loadBundle(env: Env): Promise<FullBundle> {
  const raw = await env.KV.get(CONTENT_BUNDLE_KEY);
  if (!raw) throw new Error('content bundle missing in KV');
  return fullBundle.parse(JSON.parse(raw));
}

/** Collection-group read of every plot (once a day): the distinct H3 cells and their centres. */
export async function refreshActiveCells(env: Env, fs: Firestore = firestore(env)): Promise<ActiveCell[]> {
  const plots = await fs.query<Pick<Plot, 'h3Cell'>>('plots', { allDescendants: true });
  const cells = [...new Set(plots.map((p) => p.data.h3Cell).filter((c): c is string => typeof c === 'string' && c.length > 0))].sort();
  const list = cells.map((cell) => {
    const [lat, lon] = cellToLatLng(cell);
    return { cell, lat, lon };
  });
  await env.KV.put(ACTIVE_CELLS_KEY, JSON.stringify(list));
  return list;
}

interface Affected {
  farmerIds: string[];
  /** Stage of each running crop in the cell, for the sensitivity. */
  stageKeys: (string | undefined)[];
}

/** Farmers with a plot in the cell and the stages of their running crops: 2 queries. */
async function affectedIn(fs: Firestore, bundle: FullBundle, cell: string, today: string): Promise<Affected> {
  const plots = await fs.query('plots', { allDescendants: true, where: [['h3Cell', 'EQUAL', cell]] });
  const owners = plots.map((p) => ({ farmerId: p.path.split('/')[1]!, plotId: p.id }));
  const farmerIds = [...new Set(owners.map((o) => o.farmerId))].sort();
  const plotIds = owners.map((o) => o.plotId).slice(0, 30);
  const plans = plotIds.length
    ? await fs.query<Pick<CropPlan, 'variantId' | 'sowDate' | 'plotId'>>('cropPlans', {
        allDescendants: true,
        where: [
          ['status', 'EQUAL', 'active'],
          ['plotId', 'IN', plotIds],
        ],
      })
    : [];
  const stageKeys = plans.map((p) => {
    const v = bundle.variants.find((x) => x.id === p.data.variantId);
    return v ? stageForDay(v.stages, cropDay(p.data.sowDate, today))?.key : undefined;
  });
  return { farmerIds, stageKeys };
}

const endOfDayIst = (date: string, extraDays = 0) => Math.floor((Date.parse(`${date}T23:59:59+05:30`) + extraDays * 86_400_000) / 1000);

/** Creates the event for a threat window, or widens the open draft. Returns the event id when written. */
export async function upsertRiskDraft(env: Env, fs: Firestore, bundle: FullBundle, cell: string, w: ThreatWindow, today: string): Promise<string | null> {
  const key = openEventKey(cell, w.threat);
  const openId = await env.KV.get(key);
  const now = new Date();
  const affected = await affectedIn(fs, bundle, cell, today);
  const sens = Math.max(0, ...(affected.stageKeys.length ? affected.stageKeys : [undefined]).map((s) => stageSensitivity(s, w.threat, bundle.playbooks)));
  const severity = eventSeverity(w.level, sens);
  if (openId) {
    const open = await fs.get<RiskEvent>(`riskEvents/${openId}`);
    // Approved or sent: the farmers already have it; a closed one (false alarm) stays closed.
    if (open && open.data.status !== 'draft') return null;
    if (open) {
      const d = open.data;
      await fs.set(
        `riskEvents/${openId}`,
        {
          from: w.from < d.from ? w.from : d.from,
          to: w.to > d.to ? w.to : d.to,
          severity: Math.max(d.severity, severity),
          affectedFarmerIds: [...new Set([...d.affectedFarmerIds, ...affected.farmerIds])].sort(),
          updatedAt: now,
        },
        { merge: true },
      );
      await env.KV.put(key, openId, { expiration: endOfDayIst(w.to > d.to ? w.to : d.to, 1) });
      return openId;
    }
  }
  const mostCommonStage = affected.stageKeys.find(Boolean);
  const id = `${cell}_${w.threat}_${w.from}`;
  const event: RiskEvent = {
    threat: w.threat,
    cells: [cell],
    from: w.from,
    to: w.to,
    severity,
    affectedFarmerIds: affected.farmerIds,
    draft: { title: THREAT_TITLE[w.threat], steps: playbookSteps(w.threat, mostCommonStage, bundle.playbooks) },
    status: 'draft',
    createdAt: now as unknown as RiskEvent['createdAt'],
    updatedAt: now as unknown as RiskEvent['updatedAt'],
    schemaVersion: SCHEMA_VERSION,
  };
  await fs.create(`riskEvents/${id}`, event as unknown as Record<string, unknown>);
  await env.KV.put(key, id, { expiration: endOfDayIst(w.to, 1) });
  return id;
}

/**
 * A20: fetches one cell now (a plot whose cell was never scanned), writes `weatherCells/{cell}`
 * and adds the cell to the scan list so the 5-minute job keeps it fresh. No risk drafts here: the
 * scan makes them on its next pass. Returns the stored days.
 */
export async function fetchCellNow(env: Env, cell: string, opts: { fetchImpl?: typeof fetch; now?: Date } = {}): Promise<{ days: DaySummary[]; fetchedAt: Date }> {
  const now = opts.now ?? new Date();
  const today = istToday();
  const [lat, lon] = cellToLatLng(cell);
  const r = await fetchMetForecast(lat, lon, { userAgent: env.MET_USER_AGENT ?? 'AnvaddyaFarms/1.0', ifModifiedSince: null, ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}), now });
  if (r.status === 'not_modified') throw new Error('unexpected not_modified');
  const bundle = await loadBundle(env);
  const days = r.days.filter((d) => d.date >= today);
  const flags = scanForecast(days, bundle.thresholds);
  await firestore(env).set(path.weatherCell(cell), { fetchedAt: now, expiresAt: r.expires, days, hours: r.hours, flags, updatedAt: now, createdAt: now, schemaVersion: SCHEMA_VERSION });
  await env.KV.put(metaKey(cell), JSON.stringify({ expiresAt: r.expires.getTime(), lastModified: r.lastModified }));
  const cells = JSON.parse((await env.KV.get(ACTIVE_CELLS_KEY)) ?? '[]') as ActiveCell[];
  if (!cells.some((c) => c.cell === cell)) await env.KV.put(ACTIVE_CELLS_KEY, JSON.stringify([...cells, { cell, lat, lon }]));
  return { days, fetchedAt: now };
}

export interface ScanResult {
  scanned: number;
  skipped: number;
  notModified: number;
  events: string[];
  failed: number;
}

/** One cron run. `fetchImpl` is for tests. */
export async function runWeatherScan(env: Env, opts: { fetchImpl?: typeof fetch; now?: Date; cellsPerRun?: number } = {}): Promise<ScanResult> {
  const started = new Date().toISOString();
  const fs = firestore(env);
  const now = opts.now ?? new Date();
  const today = istToday();
  const result: ScanResult = { scanned: 0, skipped: 0, notModified: 0, events: [], failed: 0 };
  let ok = 1;
  try {
    const bundle = await loadBundle(env);
    const rawCells = await env.KV.get(ACTIVE_CELLS_KEY);
    const cells: ActiveCell[] = rawCells ? (JSON.parse(rawCells) as ActiveCell[]) : await refreshActiveCells(env, fs);
    if (!cells.length) return result;
    const per = Math.min(opts.cellsPerRun ?? CELLS_PER_RUN, cells.length);
    const start = Number((await env.KV.get(CURSOR_KEY)) ?? 0) % cells.length;
    const batch = Array.from({ length: per }, (_, i) => cells[(start + i) % cells.length]!);
    await env.KV.put(CURSOR_KEY, String((start + per) % cells.length));
    const history: [string, string, string][] = [];

    for (const c of batch) {
      const meta = JSON.parse((await env.KV.get(metaKey(c.cell))) ?? 'null') as { expiresAt: number; lastModified: string | null } | null;
      if (meta && meta.expiresAt > now.getTime()) {
        result.skipped++;
        continue;
      }
      try {
        const r = await fetchMetForecast(c.lat, c.lon, {
          userAgent: env.MET_USER_AGENT ?? 'AnvaddyaFarms/1.0',
          ifModifiedSince: meta?.lastModified ?? null,
          ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
          now,
        });
        if (r.status === 'not_modified') {
          result.notModified++;
          await env.KV.put(metaKey(c.cell), JSON.stringify({ expiresAt: r.expires.getTime(), lastModified: meta?.lastModified ?? null }));
          continue;
        }
        const days: DaySummary[] = r.days.filter((d) => d.date >= today);
        const flags = scanForecast(days, bundle.thresholds);
        await fs.set(path.weatherCell(c.cell), { fetchedAt: now, expiresAt: r.expires, days, hours: r.hours, flags, updatedAt: now, createdAt: now, schemaVersion: SCHEMA_VERSION });
        await env.KV.put(metaKey(c.cell), JSON.stringify({ expiresAt: r.expires.getTime(), lastModified: r.lastModified }));
        if (days[0]) history.push([c.cell, days[0].date, JSON.stringify(days[0])]);
        for (const w of threatWindows(flags)) {
          const id = await upsertRiskDraft(env, fs, bundle, c.cell, w, today);
          if (id) result.events.push(id);
        }
        result.scanned++;
      } catch (e) {
        result.failed++;
        console.error('weatherScan cell failed', e instanceof Error ? e.message.slice(0, 120) : 'error');
      }
    }
    if (history.length) {
      // weather_history keeps one row per cell and day (no personal data): the latest forecast for today.
      // Skipped once today's D1 write budget is used (D14); Firestore weather docs are unaffected.
      if ((await d1Remaining(env)) > 0) {
        const stmt = env.DB.prepare('INSERT OR REPLACE INTO weather_history (h3_cell, date, json) VALUES (?, ?, ?)');
        await recordD1Writes(env, rowsWritten(await env.DB.batch(history.map((h) => stmt.bind(...h)))));
      }
    }
    if (result.failed) ok = 0;
    return result;
  } catch (e) {
    ok = 0;
    throw e;
  } finally {
    await env.DB.prepare('INSERT OR REPLACE INTO job_runs (job, started_at, finished_at, ok, notes) VALUES (?, ?, ?, ?, ?)')
      .bind('weatherScan', started, new Date().toISOString(), ok, JSON.stringify({ ...result, events: result.events.length }))
      .run();
  }
}
