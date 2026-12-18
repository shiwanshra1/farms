-- Phase 2 M1: the ML feature store (spec §6.4). Built offline by ml/pipelines/ on the founder's PC and
-- loaded with `wrangler d1 execute --file` in files of <= 90k rows. No personal data: areas are H3
-- res-7 cells (~5 km²) and districts, never a plot, a farmer or exact coordinates.

-- One row per H3 res-7 cell inside a pilot district, plus one neighbour ring.
CREATE TABLE IF NOT EXISTS cell_features (
  cell TEXT PRIMARY KEY,          -- H3 res-7 index (hex)
  district_lgd TEXT NOT NULL,     -- district the cell centre falls in (ring cells: nearest pilot district)
  state_lgd TEXT NOT NULL,
  ring INTEGER NOT NULL,          -- 0 inside a pilot district, 1 neighbour ring
  agro_region TEXT,               -- content region for the district (district entry, else state default)
  soil_ph REAL,                   -- SoilGrids 0-15 cm, median of the cell's farmland points
  soil_soc_gkg REAL,              -- soil organic carbon, g/kg
  soil_n_gkg REAL,                -- total nitrogen, g/kg
  soil_clay_pct REAL,
  soil_sand_pct REAL,
  soil_silt_pct REAL,
  soil_cec REAL,                  -- cmol(c)/kg
  soil_texture TEXT,              -- USDA texture class from clay/sand/silt
  soil_points INTEGER NOT NULL DEFAULT 0, -- how many sample points had soil values
  elev_m REAL,                    -- Copernicus DEM 90 m, mean of sample points
  slope_deg REAL,                 -- mean slope of sample points
  cropland_pct REAL,              -- ESA WorldCover 2021 share of sample points
  built_pct REAL,
  tree_pct REAL,
  water_pct REAL,
  rain_mm_year REAL,              -- NASA POWER climatology (0.5° grid point nearest the cell)
  t_mean_c REAL,
  climate_json TEXT,              -- {"rain_mm":[12],"t_mean":[12],"t_max":[12],"t_min":[12],"rh":[12],"solar":[12]}
  sources TEXT NOT NULL,          -- source versions, e.g. "soilgrids-2.0;power-clim;cop-dem-90;worldcover-2021-v200"
  built_at TEXT NOT NULL          -- YYYY-MM-DD
);
CREATE INDEX IF NOT EXISTS cell_features_district ON cell_features (district_lgd);

-- District x crop x year x season history (data.gov.in APY now, ICRISAT DLD when downloaded).
CREATE TABLE IF NOT EXISTS district_crop_stats (
  district_lgd TEXT NOT NULL,
  crop_src TEXT NOT NULL,         -- crop name as the source writes it
  crop_id TEXT,                   -- our content crop id when it maps, else NULL
  year INTEGER NOT NULL,          -- crop year start, e.g. 2013 for 2013-14
  season TEXT NOT NULL,           -- kharif | rabi | zaid | whole_year | other
  area_ha REAL,
  production_t REAL,              -- tonnes (bales/nuts kept as reported, see unit)
  unit TEXT NOT NULL DEFAULT 't',
  yield_t_ha REAL,
  source TEXT NOT NULL,           -- datagov-apy | icrisat-dld
  PRIMARY KEY (district_lgd, crop_src, year, season, source)
);
CREATE INDEX IF NOT EXISTS district_crop_stats_crop ON district_crop_stats (crop_id, district_lgd);

-- Monthly ENSO and IOD history; the current outlook lives in KV `outlook:current`.
CREATE TABLE IF NOT EXISTS outlook_history (
  month TEXT PRIMARY KEY,         -- YYYY-MM
  oni REAL,                       -- NOAA CPC ONI, the 3-month season centred on this month
  iod REAL,                       -- NOAA PSL DMI (HadISST)
  enso_phase TEXT,                -- el_nino | la_nina | neutral (ONI >= 0.5 / <= -0.5)
  source TEXT NOT NULL
);
