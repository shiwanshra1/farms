import { NOTICE_VERSION } from '@anvaddya/content';
import {
  SCHEMA_VERSION,
  channel,
  consentRecord,
  defaultLocalUnit,
  farmer,
  languageCode,
  phoneIndex,
  stateId,
  toE164India,
  type Channel,
  type Purpose,
  type Role,
} from '@anvaddya/shared';
import type {
  CreateFarmerInput,
  CsvImportReport,
  CsvRowValidation,
  PreparedFarmerWrite,
} from './types';

function makeId(prefix: string, seed: string): string {
  const clean = seed.replace(/[^a-zA-Z0-9]/g, '').slice(-8) || 'row';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${clean}_${rand}`;
}

export interface ActorIdentity {
  uid: string;
  role: Role;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function buildFarmerWriteBundle(
  input: CreateFarmerInput,
  actor: ActorIdentity,
  now = new Date(),
  noticeVersion = NOTICE_VERSION,
): { ok: true; data: PreparedFarmerWrite } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const normalizedPhone = toE164India(input.phone);
  if (!normalizedPhone) {
    errors.push('Invalid Indian mobile number (expected 10 digits or +91…)');
  }
  if (!input.isAdultConfirmed) {
    errors.push('Farmer must be 18+ (isAdultConfirmed=true)');
  }
  if (!input.consentNote.trim()) {
    errors.push('Verbal consent note is required');
  }

  const parsedLang = languageCode.safeParse(input.language);
  if (!parsedLang.success) {
    errors.push(`Unsupported language: ${input.language}`);
  }
  const parsedState = stateId.safeParse(input.stateId.toUpperCase());
  if (!parsedState.success) {
    errors.push(`Invalid stateId: ${input.stateId}`);
  }
  if (!input.districtId.trim()) {
    errors.push('districtId is required');
  }
  if (!input.villageName.trim()) {
    errors.push('villageName is required');
  }

  const validChannels: Channel[] = [];
  for (const c of input.channels) {
    const pc = channel.safeParse(c);
    if (pc.success && !validChannels.includes(pc.data)) {
      validChannels.push(pc.data);
    }
  }
  if (validChannels.length === 0) {
    errors.push('At least one valid channel (app | whatsapp | voice) is required');
  }

  if (errors.length > 0 || !normalizedPhone || !parsedLang.success || !parsedState.success) {
    return { ok: false, errors };
  }

  const farmerId = makeId('frm', normalizedPhone);
  // A36: rules require a staff-created farmer's consent at this fixed id, in the same batch.
  const consentId = 'onboarding';
  const isoNow = now.toISOString();

  const farmerCandidate = {
    farmerId,
    name: input.name.trim(),
    phone: normalizedPhone,
    language: parsedLang.data,
    channels: validChannels,
    stateId: parsedState.data,
    districtId: input.districtId.trim(),
    villageName: input.villageName.trim(),
    hasSmartphone: input.hasSmartphone,
    isAdultConfirmed: true as const,
    createdBy: { uid: actor.uid, role: actor.role },
    landUnit: defaultLocalUnit(parsedState.data),
    createdAt: isoNow,
    updatedAt: isoNow,
    schemaVersion: SCHEMA_VERSION,
  };

  const parsedFarmer = farmer.safeParse(farmerCandidate);
  if (!parsedFarmer.success) {
    return {
      ok: false,
      errors: parsedFarmer.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`),
    };
  }

  const purposes: Purpose[] = input.whatsappAlerts ? ['core', 'whatsapp_alerts'] : ['core'];
  const consentCandidate = {
    noticeVersion,
    purposes,
    language: parsedLang.data,
    method: 'agent_verbal' as const,
    at: isoNow,
    witnessUid: actor.uid,
    createdAt: isoNow,
    updatedAt: isoNow,
    schemaVersion: SCHEMA_VERSION,
  };
  const parsedConsent = consentRecord.safeParse(consentCandidate);
  if (!parsedConsent.success) {
    return {
      ok: false,
      errors: parsedConsent.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`),
    };
  }

  const phoneIndexCandidate = {
    farmerId,
    createdAt: isoNow,
    updatedAt: isoNow,
    schemaVersion: SCHEMA_VERSION,
  };
  const parsedIndex = phoneIndex.safeParse(phoneIndexCandidate);
  if (!parsedIndex.success) {
    return {
      ok: false,
      errors: parsedIndex.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`),
    };
  }

  return {
    ok: true,
    data: {
      farmerId,
      farmerDoc: parsedFarmer.data,
      consentId,
      consentDoc: parsedConsent.data,
      phoneE164: normalizedPhone,
      phoneIndexDoc: parsedIndex.data,
      consentNote: input.consentNote.trim(),
    },
  };
}

export function parseAndValidateFarmersCsv(
  csvText: string,
  actor: ActorIdentity,
  now = new Date(),
): CsvImportReport {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { totalRows: 0, validCount: 0, invalidCount: 0, rows: [] };
  }

  const headers = parseCsvLine(lines[0]!).map((h) => h.trim());
  const indexOf = (col: string) => headers.indexOf(col);

  const requiredCols = ['name', 'phone', 'language', 'stateId', 'districtId', 'villageName'];
  const missingCols = requiredCols.filter((c) => indexOf(c) < 0);
  if (missingCols.length > 0) {
    return {
      totalRows: lines.length - 1,
      validCount: 0,
      invalidCount: lines.length - 1,
      rows: lines.slice(1).map((_, idx) => ({
        rowNumber: idx + 2,
        name: '',
        phone: '',
        stateId: '',
        districtId: '',
        valid: false,
        errors: [`Missing required CSV columns: ${missingCols.join(', ')}`],
      })),
    };
  }

  const seenPhones = new Set<string>();
  const rows: CsvRowValidation[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const get = (col: string) => {
      const idx = indexOf(col);
      return idx >= 0 ? (cells[idx] ?? '').trim() : '';
    };

    const name = get('name');
    const phone = get('phone');
    const state = get('stateId');
    const districtId = get('districtId');
    const consentMethodRaw = get('consentMethod') || 'agent_verbal';

    const extraErrors: string[] = [];
    if (consentMethodRaw !== 'agent_verbal') {
      extraErrors.push(
        `CSV import only accepts consentMethod=agent_verbal (got "${consentMethodRaw}")`,
      );
    }

    const channelsRaw = get('channels')
      .split(/[|;]/)
      .map((s) => s.trim())
      .filter(Boolean) as Channel[];

    const result = buildFarmerWriteBundle(
      {
        name,
        phone,
        language: (get('language') || 'hi') as CreateFarmerInput['language'],
        stateId: state,
        districtId,
        villageName: get('villageName'),
        hasSmartphone: get('hasSmartphone').toLowerCase() === 'true',
        channels: channelsRaw.length > 0 ? channelsRaw : ['voice'],
        isAdultConfirmed: get('isAdultConfirmed').toLowerCase() === 'true',
        consentNote: get('consentNote'),
        whatsappAlerts: get('whatsappAlerts').toLowerCase() === 'true',
      },
      actor,
      now,
    );

    if (!result.ok) {
      rows.push({
        rowNumber: i + 1,
        name,
        phone,
        stateId: state,
        districtId,
        valid: false,
        errors: [...extraErrors, ...result.errors],
      });
      continue;
    }

    if (seenPhones.has(result.data.phoneE164)) {
      rows.push({
        rowNumber: i + 1,
        name,
        phone: result.data.phoneE164,
        stateId: state,
        districtId,
        valid: false,
        errors: [...extraErrors, `Duplicate phone in CSV: ${result.data.phoneE164}`],
      });
      continue;
    }

    if (extraErrors.length > 0) {
      rows.push({
        rowNumber: i + 1,
        name,
        phone: result.data.phoneE164,
        stateId: state,
        districtId,
        valid: false,
        errors: extraErrors,
      });
      continue;
    }

    seenPhones.add(result.data.phoneE164);
    rows.push({
      rowNumber: i + 1,
      name: result.data.farmerDoc.name,
      phone: result.data.phoneE164,
      stateId: result.data.farmerDoc.stateId,
      districtId: result.data.farmerDoc.districtId,
      valid: true,
      errors: [],
      prepared: result.data,
    });
  }

  const validCount = rows.filter((r) => r.valid).length;
  return {
    totalRows: rows.length,
    validCount,
    invalidCount: rows.length - validCount,
    rows,
  };
}
