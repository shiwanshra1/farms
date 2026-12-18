-- Phase 2 M8: monitoring. No personal data: model ids, versions, periods, counters and binned
-- feature counts only (tested in migrations.test.ts).

-- Live model inputs of the day, binned with the active model's training edges: JSON
-- { feature: [counts…] }. The weekly drift check compares 7 days of it with the training histogram.
ALTER TABLE ml_runs ADD COLUMN hist TEXT;

-- Realised vs predicted after harvests, and farmer feedback, per model version and month.
CREATE TABLE IF NOT EXISTS ml_outcomes (
  period TEXT NOT NULL,                  -- IST month of the harvest or feedback log, YYYY-MM
  model TEXT NOT NULL,                   -- yield | price | suitability | risk | profit
  model_version TEXT NOT NULL,
  harvests INTEGER NOT NULL DEFAULT 0,   -- crop plans with a final harvest and a prediction
  inside INTEGER NOT NULL DEFAULT 0,     -- actual inside the predicted P10–P90 range
  abs_err REAL NOT NULL DEFAULT 0,       -- sum of |actual − P50|
  feedback_yes INTEGER NOT NULL DEFAULT 0,
  feedback_partly INTEGER NOT NULL DEFAULT 0,
  feedback_no INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (period, model, model_version)
);
