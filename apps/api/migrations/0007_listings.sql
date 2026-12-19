-- Phase 2 B18: the marketplace catalogue mirror (§9.1). The buyer catalogue reads this, never
-- Firestore (0 Firestore reads). Non-personal fields only: no seller id, name, phone or exact place;
-- the H3 res-7 cell (~5 km²) and the village are the only location (tested in migrations.test.ts).
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,            -- listings/{id} in Firestore
  category TEXT NOT NULL,         -- produce | byproduct
  item_key TEXT NOT NULL,         -- content key: crop id or byproduct (straw, husk, compost …)
  crop_id TEXT,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  price_rs INTEGER NOT NULL,      -- per unit, whole rupees
  available_from TEXT NOT NULL,   -- YYYY-MM-DD
  available_to TEXT NOT NULL,
  delivery TEXT NOT NULL,         -- pickup | delivery | both
  organic INTEGER NOT NULL DEFAULT 0,
  grade TEXT,
  village TEXT NOT NULL,          -- village label shown to buyers
  village_id TEXT,                -- LGD code, for the cascade's first round
  district_id TEXT NOT NULL,
  cell TEXT NOT NULL,             -- H3 res 7
  status TEXT NOT NULL,           -- active | paused | sold | expired
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS listings_cell ON listings (cell, status);
CREATE INDEX IF NOT EXISTS listings_village ON listings (village_id, status);
