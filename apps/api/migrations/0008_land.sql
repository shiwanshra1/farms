-- Phase 2 B19: verified land listings, public fields only (§11.3). The buy/lease screen reads this,
-- never Firestore. No owner id, name, record number or boundary: the pin is the village's map point
-- (or the ~5 km² H3 cell centre), not the field (tested in migrations.test.ts).
CREATE TABLE IF NOT EXISTS land_listings (
  id TEXT PRIMARY KEY,            -- landListings/{id}
  kind TEXT NOT NULL,             -- sell | lease_out
  area_acres REAL NOT NULL,
  price_rs INTEGER NOT NULL,
  price_unit TEXT NOT NULL,       -- total | per_acre | per_acre_year
  lease_years INTEGER,
  water TEXT NOT NULL,            -- comma-separated water sources
  road INTEGER,
  soil TEXT,
  village TEXT NOT NULL,
  district_id TEXT NOT NULL,
  state_id TEXT NOT NULL,
  pin_lat REAL NOT NULL,
  pin_lng REAL NOT NULL,
  verified_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS land_listings_district ON land_listings (district_id, kind);
