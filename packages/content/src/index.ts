import agroRegions from '../data/agroRegions.json';
import careTemplates from '../data/careTemplates.json';
import commodities from '../data/commodities.json';
import costs from '../data/costs.json';
import crops from '../data/crops.json';
import districts from '../data/districts.json';
import districtSoil from '../data/districtSoil.json';
import mandiPlaceholders from '../data/mandiPlaceholders.json';
import msp from '../data/msp.json';
import pilotRegions from '../data/pilotRegions.json';
import playbooks from '../data/playbooks.json';
import privacyNotice from '../data/privacyNotice.json';
import riskCalendar from '../data/riskCalendar.json';
import schemes from '../data/schemes.json';
import stateDefaultRegion from '../data/stateDefaultRegion.json';
import thresholds from '../data/thresholds.json';
import thresholds11 from '../data/thresholds11.json';
import variants from '../data/variants.json';

export const WATER_SOURCES = ['canal', 'tubewell', 'borewell', 'pond', 'rainfed'] as const;
export type ContentWaterSource = (typeof WATER_SOURCES)[number];
export const NOTICE_VERSION = privacyNotice.version;

export const contentData = {
  agroRegions,
  districts,
  districtSoil,
  crops,
  variants,
  careTemplates,
  playbooks,
  thresholds,
  riskCalendar,
  schemes,
  privacyNotice,
  mandiPlaceholders,
  // UX 1.1 (C10)
  commodities,
  msp,
  costs,
  stateDefaultRegion,
  thresholds11,
  // Phase 2 (D14)
  pilotRegions,
} as const;

export {
  agroRegions,
  careTemplates,
  commodities,
  costs,
  crops,
  districts,
  districtSoil,
  mandiPlaceholders,
  msp,
  pilotRegions,
  playbooks,
  privacyNotice,
  riskCalendar,
  schemes,
  stateDefaultRegion,
  thresholds,
  thresholds11,
  variants,
};
