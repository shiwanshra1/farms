import { SCHEMA_VERSION, h3CellFor, type I18nText, type RiskEvent } from '@anvaddya/shared';

export interface RiskQueueItem {
  id: string;
  event: RiskEvent;
}

export interface ApproveRiskInput {
  id: string;
  approverUid: string;
  draft?: {
    title: I18nText;
    steps: I18nText[];
  };
}

export interface FalseAlarmRiskInput {
  id: string;
  approverUid: string;
}

const nowIso = '2026-12-12T12:00:00.000Z';

function seedRiskEvents(): RiskQueueItem[] {
  return [
    {
      id: 'risk_ballia_rain_1',
      event: {
        threat: 'heavy_rain',
        cells: [h3CellFor({ lat: 25.8812, lng: 84.2115 })],
        zoneIds: ['zone-ballia-1'],
        from: '2026-12-14',
        to: '2026-12-16',
        severity: 3,
        affectedFarmerIds: ['demo_ballia_1'],
        status: 'draft',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
        draft: {
          title: {
            hi: 'बलिया में भारी बारिश की चेतावनी',
            en: 'Heavy rain alert for Ballia',
          },
          steps: [
            {
              hi: 'खेत की मेड़ के निचले हिस्से से पानी निकासी नाली साफ रखें।',
              en: 'Clear field drainage outlets at the lowest bund edge.',
            },
            {
              hi: 'अगले 48 घंटे छिड़काव और खाद टाल दें।',
              en: 'Postpone spraying and top-dressing for the next 48 hours.',
            },
          ],
        },
      },
    },
    {
      id: 'risk_karnal_frost_1',
      event: {
        threat: 'frost',
        cells: [h3CellFor({ lat: 29.8321, lng: 76.9245 })],
        zoneIds: ['zone-karnal-1'],
        from: '2026-12-22',
        to: '2026-12-24',
        severity: 2,
        affectedFarmerIds: ['demo_karnal_1'],
        status: 'draft',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
        draft: {
          title: {
            hi: 'करनाल में पाले की संभावना',
            en: 'Frost advisory for Karnal',
          },
          steps: [
            {
              hi: 'पाला पड़ने की रात से पहले शाम को हल्की सिंचाई करें।',
              en: 'Apply light evening irrigation before the frost night.',
            },
          ],
        },
      },
    },
    {
      id: 'risk_nagpur_heat_1',
      event: {
        threat: 'heatwave',
        cells: [h3CellFor({ lat: 21.2733, lng: 78.5872 })],
        zoneIds: ['zone-nagpur-1'],
        from: '2026-04-10',
        to: '2026-04-13',
        severity: 2,
        affectedFarmerIds: ['demo_nagpur_1'],
        status: 'approved',
        approvedBy: 'demo_staff',
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: SCHEMA_VERSION,
        draft: {
          title: {
            hi: 'नागपुर संतरा बागों के लिए लू चेतावनी',
            en: 'Heatwave alert for Nagpur orchards',
          },
          steps: [
            {
              hi: 'दोपहर की जगह भोर या शाम में सिंचाई करें और पलवार बढ़ाएँ।',
              en: 'Irrigate at dawn or dusk and strengthen basin mulch.',
            },
          ],
        },
      },
    },
  ];
}

const demoRiskEvents = seedRiskEvents();

export function demoListRiskEvents(opts: {
  status: string;
  zoneId: string;
  search: string;
}): RiskQueueItem[] {
  return demoRiskEvents.filter((item) => {
    if (opts.zoneId !== 'all' && !(item.event.zoneIds ?? []).includes(opts.zoneId)) {
      return false;
    }
    if (opts.status !== 'all' && item.event.status !== opts.status) {
      return false;
    }
    if (opts.search.trim()) {
      const q = opts.search.trim().toLowerCase();
      const hit =
        item.event.threat.toLowerCase().includes(q) ||
        item.event.draft.title.en.toLowerCase().includes(q) ||
        item.event.draft.title.hi.toLowerCase().includes(q) ||
        item.event.cells.some((c) => c.toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  });
}

export function demoApproveRiskEvent(input: ApproveRiskInput): boolean {
  const item = demoRiskEvents.find((r) => r.id === input.id);
  if (!item) return false;
  if (input.draft) {
    item.event.draft = input.draft;
  }
  item.event.status = 'approved';
  item.event.approvedBy = input.approverUid;
  item.event.updatedAt = new Date().toISOString();
  return true;
}

export function demoMarkFalseAlarmRiskEvent(input: FalseAlarmRiskInput): boolean {
  const item = demoRiskEvents.find((r) => r.id === input.id);
  if (!item) return false;
  item.event.status = 'false_alarm';
  item.event.approvedBy = input.approverUid;
  item.event.updatedAt = new Date().toISOString();
  return true;
}
