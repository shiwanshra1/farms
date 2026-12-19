import { ACTION_CHIPS, FEEDBACK_CHIPS, PROBLEM_CHIPS, SOLD_WHERE, farmLog, type FarmLog } from '@anvaddya/shared';

/** A24 (§8.1–8.3): the four farmer logs. Pure: form values → a doc the shared schema accepts. */
export const LOG_KINDS = ['action', 'problem', 'harvest', 'feedback'] as const;
export type LogKind = (typeof LOG_KINDS)[number];
export { ACTION_CHIPS, FEEDBACK_CHIPS, PROBLEM_CHIPS, SOLD_WHERE };

type NoMeta<T> = T extends unknown ? Omit<T, 'createdAt' | 'updatedAt'> : never;
export type LogDoc = NoMeta<FarmLog>;

/** A number typed by the farmer ("1,400" → 1400); empty or bad → undefined. */
export function num(text: string | undefined): number | undefined {
  const t = (text ?? '').replace(/[,\s₹]/g, '');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export interface LogForm {
  date: string;
  chip?: string;
  qty?: string;
  qtyUnit?: string;
  costRs?: string;
  severity?: 1 | 2 | 3;
  affectedPct?: string;
  soldNow?: boolean;
  priceRsPerQtl?: string;
  soldWhere?: string;
  lastPicking?: boolean;
  overall?: number;
  adviceRight?: 'yes' | 'partly' | 'no';
  growAgain?: boolean;
  wentWrong?: string[];
  note?: string;
}

/** Builds and validates one log doc. Null when required answers are missing or out of range. */
export function buildLog(kind: LogKind, planId: string, plotId: string, f: LogForm): LogDoc | null {
  const note = f.note?.trim() ? { note: f.note.trim().slice(0, 500) } : {};
  const opt = <K extends string, V>(k: K, v: V | undefined) => (v === undefined ? {} : ({ [k]: v } as Record<K, V>));
  const base = { planId, plotId, date: f.date, schemaVersion: 1, ...note };
  let raw: Record<string, unknown>;
  switch (kind) {
    case 'action': {
      const qty = num(f.qty);
      const cost = num(f.costRs);
      raw = {
        kind,
        ...base,
        ...opt('chip', f.chip),
        ...(qty ? { qty, ...opt('qtyUnit', f.qtyUnit?.trim() || undefined) } : {}),
        ...opt('costRs', cost === undefined ? undefined : Math.round(cost)),
      };
      break;
    }
    case 'problem': {
      const pct = num(f.affectedPct);
      raw = { kind, ...base, ...opt('chip', f.chip), ...opt('severity', f.severity), ...opt('affectedPct', pct) };
      break;
    }
    case 'harvest': {
      const qty = num(f.qty);
      if (qty === undefined) return null;
      const price = num(f.priceRsPerQtl);
      raw = {
        kind,
        ...base,
        qty,
        qtyUnit: f.qtyUnit === 'kg' ? 'kg' : 'qtl',
        soldNow: !!f.soldNow,
        ...(f.soldNow ? { ...opt('priceRsPerQtl', price === undefined ? undefined : Math.round(price)), ...opt('soldWhere', f.soldWhere) } : {}),
        lastPicking: !!f.lastPicking,
      };
      break;
    }
    case 'feedback':
      if (!f.overall || !f.adviceRight || f.growAgain === undefined) return null;
      raw = { kind, ...base, overall: f.overall, adviceRight: f.adviceRight, growAgain: f.growAgain, wentWrong: f.wentWrong ?? [] };
      break;
  }
  // Validate with the shared schema; the server stamps the times, so stand-ins are used here.
  const now = new Date().toISOString();
  const out = farmLog.safeParse({ ...raw, createdAt: now, updatedAt: now });
  if (!out.success) return null;
  const { createdAt: _c, updatedAt: _u, ...doc } = out.data;
  return doc as LogDoc;
}

/** "Feedback appears after the last harvest": a harvested plan without a feedback log asks for it. */
export function needsFeedback(planStatus: string | undefined, logs: { kind?: unknown; deletedAt?: unknown }[]): boolean {
  return planStatus === 'harvested' && !logs.some((l) => l.kind === 'feedback' && !l.deletedAt);
}
