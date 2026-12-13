-- UX 1.1 §8.2 with the §18 fast path: pan-India mandi prices keyed by LGD district codes.
-- Public market data only; nothing personal.

ALTER TABLE mandi_prices ADD COLUMN state_lgd TEXT;
ALTER TABLE mandi_prices ADD COLUMN district_lgd TEXT;
CREATE INDEX IF NOT EXISTS mandi_prices_dlgd ON mandi_prices (district_lgd, commodity, date);

-- One row per (district, market, commodity) with every month as JSON (§18.4), instead of one row
-- per month: the 5-year backfill then fits in about a day of D1 writes, and a forecast reads one row.
CREATE TABLE IF NOT EXISTS mandi_series (
  district_lgd TEXT NOT NULL,
  market TEXT NOT NULL,            -- '' = district median across markets
  commodity TEXT NOT NULL,         -- Agmarknet commodity name
  months TEXT NOT NULL,            -- JSON [[ 'YYYY-MM', median, p10, p90, days ], ...], oldest first
  updated TEXT NOT NULL,           -- YYYY-MM-DD
  PRIMARY KEY (district_lgd, market, commodity)
);
CREATE INDEX IF NOT EXISTS mandi_series_c ON mandi_series (commodity, district_lgd);
CREATE INDEX IF NOT EXISTS mandi_series_m ON mandi_series (market, commodity);

CREATE TABLE IF NOT EXISTS mandi_markets (
  market TEXT PRIMARY KEY,
  district_lgd TEXT NOT NULL,
  state_lgd TEXT NOT NULL,
  last_seen TEXT NOT NULL,         -- YYYY-MM-DD
  lat REAL, lng REAL               -- from OSM where tagged (D3); may be null
);
CREATE INDEX IF NOT EXISTS mandi_markets_d ON mandi_markets (district_lgd, last_seen);
