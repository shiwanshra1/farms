import type { RiskEvent } from '@anvaddya/shared';

/**
 * K4 Call list (§14, pending item from 15 Dec): while WhatsApp templates are off, farmers with no
 * app login get no push, so an alert for them must be phoned. Pure helpers.
 */
export type CallEvent = Pick<RiskEvent, 'threat' | 'from' | 'to' | 'severity' | 'affectedFarmerIds' | 'status'> & { id: string; title?: string };
export interface CallFarmer {
  id: string;
  name: string;
  phone?: string;
  villageName?: string;
  authUid?: string;
  language?: string;
}
export interface CallRow { eventId: string; farmer: CallFarmer; threat: string; from: string; to: string; severity: number }

/** Events still running today (approved or sent, `to` on or after today), most severe first. */
export function liveEvents(events: CallEvent[], today: string): CallEvent[] {
  return events.filter((e) => (e.status === 'approved' || e.status === 'sent') && e.to >= today).sort((a, b) => b.severity - a.severity || a.from.localeCompare(b.from));
}

/** Farmer ids to look up: each once, first event wins, at most `max`. */
export function farmerIdsToCall(events: CallEvent[], max: number): { farmerId: string; eventId: string }[] {
  const seen = new Set<string>();
  const out: { farmerId: string; eventId: string }[] = [];
  for (const e of events) {
    for (const f of e.affectedFarmerIds) {
      if (seen.has(f) || out.length >= max) continue;
      seen.add(f);
      out.push({ farmerId: f, eventId: e.id });
    }
  }
  return out;
}

/** Only farmers with no app login and a phone number need a call. */
export function needsCall(f: CallFarmer): boolean {
  return !f.authUid && !!f.phone;
}
