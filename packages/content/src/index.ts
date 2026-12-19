import agroRegions from '../data/agroRegions.json';
import careTemplates from '../data/careTemplates.json';
import combos from '../data/combos.json';
import commodities from '../data/commodities.json';
import compatibility from '../data/compatibility.json';
import costs from '../data/costs.json';
import crops from '../data/crops.json';
import districts from '../data/districts.json';
import districtSoil from '../data/districtSoil.json';
import livestock from '../data/livestock.json';
import mandiPlaceholders from '../data/mandiPlaceholders.json';
import msp from '../data/msp.json';
import organic from '../data/organic.json';
import setup from '../data/setup.json';
import exportsData from '../data/exports.json';
import payTo from '../data/pay-to.json';
import pilotRegions from '../data/pilotRegions.json';
import playbooks from '../data/playbooks.json';
import privacyNotice from '../data/privacyNotice.json';
import riskCalendar from '../data/riskCalendar.json';
import rotations from '../data/rotations.json';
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
  // Phase 2 combo content (C12c)
  compatibility,
  combos,
  livestock,
  rotations,
  // A26 organic toolkit
  organic,
  // A29 setup catalogue
  setup,
  // A32 export section
  exports: exportsData,
  // A30 company UPI ID
  payTo,
} as const;

export {
  agroRegions,
  combos,
  compatibility,
  livestock,
  rotations,
  organic,
  setup,
  exportsData,
  payTo,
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
