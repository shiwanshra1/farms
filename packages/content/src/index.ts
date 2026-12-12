import agroRegions from '../data/agroRegions.json';
import careTemplates from '../data/careTemplates.json';
import crops from '../data/crops.json';
import districts from '../data/districts.json';
import districtSoil from '../data/districtSoil.json';
import mandiPlaceholders from '../data/mandiPlaceholders.json';
import playbooks from '../data/playbooks.json';
import privacyNotice from '../data/privacyNotice.json';
import riskCalendar from '../data/riskCalendar.json';
import schemes from '../data/schemes.json';
import thresholds from '../data/thresholds.json';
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
} as const;

export {
  agroRegions,
  careTemplates,
  crops,
  districts,
  districtSoil,
  mandiPlaceholders,
  playbooks,
  privacyNotice,
  riskCalendar,
  schemes,
  thresholds,
  variants,
};
