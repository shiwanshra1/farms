import type {
  ConsentRecord,
  CropPlan,
  Farmer,
  PhoneIndex,
  Plot,
  Recommendation,
  SERVICE_REQUEST_STATUSES,
  ServiceRequest,
} from '@anvaddya/shared';

export type ServiceRequestStatus = (typeof SERVICE_REQUEST_STATUSES)[number];

export interface FarmerListItem extends Farmer {
  id: string;
  hasConsent: boolean;
}

export interface FarmerFilterState {
  stateId: string;
  districtId: string;
  village: string;
  lastActive: 'all' | '7d' | '30d' | 'inactive';
  zoneId: string;
  search: string;
}

export interface CreateFarmerInput {
  name: string;
  phone: string;
  language: Farmer['language'];
  stateId: string;
  districtId: string;
  villageName: string;
  hasSmartphone: boolean;
  channels: Farmer['channels'];
  isAdultConfirmed: boolean;
  consentNote: string;
  whatsappAlerts: boolean;
}

export interface PreparedFarmerWrite {
  farmerId: string;
  farmerDoc: Farmer;
  consentId: string;
  consentDoc: ConsentRecord;
  phoneE164: string;
  phoneIndexDoc: PhoneIndex;
  consentNote: string;
}

export interface CsvRowValidation {
  rowNumber: number;
  name: string;
  phone: string;
  stateId: string;
  districtId: string;
  valid: boolean;
  errors: string[];
  prepared?: PreparedFarmerWrite;
}

export interface CsvImportReport {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  rows: CsvRowValidation[];
}

export interface Farmer360Bundle {
  farmer: FarmerListItem;
  consents: Array<ConsentRecord & { id: string }>;
  plots: Array<Plot & { id: string }>;
  cropPlans: Array<CropPlan & { id: string }>;
  recommendations: Array<Recommendation & { id: string }>;
  serviceRequests: Array<ServiceRequest & { id: string }>;
}
