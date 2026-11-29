CREATE TABLE IF NOT EXISTS case_wins (
  id SERIAL PRIMARY KEY,
  competition TEXT NOT NULL,
  organiser TEXT,
  year INT,
  position TEXT,
  team_members TEXT,
  approach TEXT,
  link TEXT
);
