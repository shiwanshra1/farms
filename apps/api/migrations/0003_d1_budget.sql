-- Phase 2 P0 (D14): rows written to D1 per IST day by our own jobs, so they stop at the budget
-- (60,000 of the free 100,000) and Data health can show the count. No personal data.
CREATE TABLE IF NOT EXISTS d1_writes (
  date TEXT PRIMARY KEY,           -- YYYY-MM-DD (IST)
  rows INTEGER NOT NULL DEFAULT 0
);
