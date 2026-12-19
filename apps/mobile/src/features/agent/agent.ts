import { defaultLocalUnit, type LanguageCode, type StateId, type VISIT_PURPOSES } from '@anvaddya/shared';
import { NOTICE_VERSION } from '@/features/onboarding/consent';
import { toE164 } from '@/features/requests/requests';

export type VisitPurpose = (typeof VISIT_PURPOSES)[number];

/** A02 / A06 form. `villageName` comes prefilled in group onboarding. */
export interface NewFarmerForm {
  name: string;
  phone: string;
  villageName: string;
  districtId: string | null;
  smartphone: boolean | null;
  language: LanguageCode;
  /** The farmer heard the notice and agreed; the agent is the witness. */
  agreed: boolean;
}

export type NewFarmerError = 'agent.err.name' | 'agent.err.phone' | 'agent.err.village' | 'agent.err.district' | 'agent.err.smartphone' | 'agent.err.consent' | 'agent.err.zone';

export interface NewFarmerWrite {
  farmerId: string;
  farmer: Record<string, unknown>;
  /** Written at consents/onboarding in the same batch (rules require it). */
  consent: Record<string, unknown>;
  phone: string | null;
}

/**
 * A02 the docs for one new farmer: the farmer (in the agent's zone, no login yet), the verbal
 * consent the agent witnessed (core purpose only; the farmer confirms on WhatsApp later with HAAN)
 * and, with a phone, the phone index so their first WhatsApp login finds this farm. Pure.
 */
export function buildNewFarmer(
  f: NewFarmerForm,
  agent: { uid: string; zones: string[] },
  stateOf: (districtId: string) => StateId | null,
  now: Date,
  rand: string,
): { ok: true; write: NewFarmerWrite } | { ok: false; error: NewFarmerError } {
  const name = f.name.trim();
  if (!name || name.length > 80) return { ok: false, error: 'agent.err.name' };
  const phone = f.phone.trim() ? toE164(f.phone) : null;
  if (f.phone.trim() && !phone) return { ok: false, error: 'agent.err.phone' };
  const villageName = f.villageName.trim();
  if (!villageName || villageName.length > 120) return { ok: false, error: 'agent.err.village' };
  const stateId = f.districtId ? stateOf(f.districtId) : null;
  if (!f.districtId || !stateId) return { ok: false, error: 'agent.err.district' };
  if (f.smartphone === null) return { ok: false, error: 'agent.err.smartphone' };
  if (!f.agreed) return { ok: false, error: 'agent.err.consent' };
  const zoneId = agent.zones[0];
  if (!zoneId) return { ok: false, error: 'agent.err.zone' };
  const farmerId = `frm_${(phone ?? name).replace(/[^a-zA-Z0-9]/g, '').slice(-8) || 'agent'}_${rand}`;
  return {
    ok: true,
    write: {
      farmerId,
      phone,
      farmer: {
        farmerId,
        name,
        ...(phone ? { phone } : {}),
        language: f.language,
        channels: f.smartphone ? ['app'] : ['voice'],
        stateId,
        districtId: f.districtId,
        villageName,
        zoneId,
        hasSmartphone: f.smartphone,
        isAdultConfirmed: true,
        createdBy: { uid: agent.uid, role: 'agent' },
        landUnit: defaultLocalUnit(stateId),
      },
      consent: { noticeVersion: NOTICE_VERSION, purposes: ['core'], language: f.language, method: 'agent_verbal', at: now, witnessUid: agent.uid },
    },
  };
}

export interface AgentFarmer {
  id: string;
  name: string;
  villageName: string;
  phone: string | null;
  hasLogin: boolean;
  zoneId: string;
  districtId: string;
  stateId: string;
}

/** A01 search by name, village or the last digits of the phone; filter by village. Pure. */
export function filterFarmers(list: AgentFarmer[], text: string, village: string | null): AgentFarmer[] {
  const q = text.trim().toLowerCase();
  return list
    .filter((f) => !village || f.villageName === village)
    .filter((f) => !q || f.name.toLowerCase().includes(q) || f.villageName.toLowerCase().includes(q) || (f.phone ?? '').endsWith(q.replace(/\D/g, '') || '\u0000'))
    .sort((a, b) => a.villageName.localeCompare(b.villageName) || a.name.localeCompare(b.name));
}

export interface VisitForm {
  purpose: VisitPurpose | null;
  note: string;
  outcome: string;
  nextVisitOn: string;
}
export type VisitError = 'agent.err.purpose' | 'agent.err.date';

/** A04 the visit log (1 doc). Pure. */
export function buildVisit(v: VisitForm, agentUid: string, today: string): { ok: true; doc: Record<string, unknown> } | { ok: false; error: VisitError } {
  if (!v.purpose) return { ok: false, error: 'agent.err.purpose' };
  const next = v.nextVisitOn.trim();
  if (next && (!/^\d{4}-\d{2}-\d{2}$/.test(next) || Number.isNaN(Date.parse(next)) || next < today)) return { ok: false, error: 'agent.err.date' };
  return {
    ok: true,
    doc: {
      kind: 'visit',
      date: today,
      agentUid,
      purpose: v.purpose,
      ...(v.outcome.trim() ? { outcome: v.outcome.trim().slice(0, 300) } : {}),
      ...(next ? { nextVisitOn: next } : {}),
      ...(v.note.trim() ? { note: v.note.trim().slice(0, 500) } : {}),
    },
  };
}

/** A05 what an agent can raise for a farmer (service request types). */
export const AGENT_REQUEST_TYPES = ['labour', 'equipment', 'expert_visit', 'scheme_help', 'insurance_help', 'integrated_farm', 'land_sell', 'other'] as const;
export type AgentRequestType = (typeof AGENT_REQUEST_TYPES)[number];
