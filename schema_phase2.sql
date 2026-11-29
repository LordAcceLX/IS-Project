-- Seniors are data only (no login). Loaded from the Google Form CSV.
CREATE TABLE IF NOT EXISTS seniors (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  batch TEXT,
  premba_domain TEXT,
  premba_company TEXT,
  premba_years NUMERIC DEFAULT 0,
  intern_company TEXT,
  intern_role TEXT,
  mentoring TEXT CHECK (mentoring IN ('Yes','No','Maybe')),
  linkedin_url TEXT
);
-- Remove the test "senior" accounts made in Phase 1
DELETE FROM users WHERE role = 'senior';
