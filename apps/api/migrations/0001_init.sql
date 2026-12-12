-- D1: non-personal or pseudonymous data only (TRD §7.5). No names, phones, emails or plot
-- coordinates here: phones appear only as salted hashes.

CREATE TABLE IF NOT EXISTS mandi_prices (
  date TEXT NOT NULL,          -- YYYY-MM-DD
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  market TEXT NOT NULL,
  commodity TEXT NOT NULL,
  variety TEXT NOT NULL DEFAULT '',
  min INTEGER,                 -- rupees per quintal
  max INTEGER,
  modal INTEGER,
  PRIMARY KEY (date, market, commodity, variety)
);
CREATE INDEX IF NOT EXISTS mandi_prices_district ON mandi_prices (district, commodity, date);
CREATE INDEX IF NOT EXISTS mandi_prices_market ON mandi_prices (market, commodity, date);

CREATE TABLE IF NOT EXISTS mandi_map (
  market TEXT PRIMARY KEY,
  district_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS weather_history (
  h3_cell TEXT NOT NULL,
  date TEXT NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (h3_cell, date)
);

CREATE TABLE IF NOT EXISTS message_log (
  id TEXT PRIMARY KEY,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  wa_id_hash TEXT NOT NULL,    -- salted SHA-256 of the WhatsApp number, never the number
  template TEXT,
  status TEXT NOT NULL,
  at TEXT NOT NULL             -- ISO instant
);
CREATE INDEX IF NOT EXISTS message_log_at ON message_log (at);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  at TEXT NOT NULL,
  meta TEXT                    -- JSON, no personal data
);
CREATE INDEX IF NOT EXISTS audit_log_at ON audit_log (at);

CREATE TABLE IF NOT EXISTS job_runs (
  job TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  ok INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  PRIMARY KEY (job, started_at)
);
