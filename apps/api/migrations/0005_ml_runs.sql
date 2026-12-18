-- Phase 2 M6: per model and day, how many predictions the Worker made, how often the baseline stood
-- in for a trained model, and how many inputs were missing (§6.7 monitoring; M8 adds drift).
-- No personal data: model ids, versions, dates and counters only (tested in migrations.test.ts).
CREATE TABLE IF NOT EXISTS ml_runs (
  date TEXT NOT NULL,             -- IST day, YYYY-MM-DD
  model TEXT NOT NULL,            -- suitability | yield | price | risk | profit
  model_version TEXT NOT NULL,    -- e.g. yield-base@1, yield-lgbm@1
  predictions INTEGER NOT NULL DEFAULT 0,
  baseline_used INTEGER NOT NULL DEFAULT 0,  -- a trained model failed and the baseline answered
  missing_inputs INTEGER NOT NULL DEFAULT 0, -- feature values missing, summed over predictions
  PRIMARY KEY (date, model, model_version)
);
