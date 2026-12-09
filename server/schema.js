// Runs every time the server starts. IF NOT EXISTS makes it safe to repeat.
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('junior','senior','admin')), batch TEXT,
  approved BOOLEAN DEFAULT FALSE, created_at TIMESTAMP DEFAULT NOW());
CREATE TABLE IF NOT EXISTS profiles (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  target_companies TEXT[] DEFAULT '{}', preferred_roles TEXT[] DEFAULT '{}', skills TEXT[] DEFAULT '{}', bio TEXT);
CREATE TABLE IF NOT EXISTS experiences (
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT CHECK (kind IN ('work','internship')), company TEXT, role TEXT, months INT);
CREATE TABLE IF NOT EXISTS seniors (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, batch TEXT, premba_domain TEXT, premba_company TEXT,
  premba_years NUMERIC DEFAULT 0, intern_company TEXT, intern_role TEXT,
  mentoring TEXT CHECK (mentoring IN ('Yes','No','Maybe')), linkedin_url TEXT);
CREATE TABLE IF NOT EXISTS case_wins (
  id SERIAL PRIMARY KEY, competition TEXT NOT NULL, organiser TEXT, year INT, position TEXT,
  team_members TEXT, approach TEXT, link TEXT);
ALTER TABLE case_wins ADD COLUMN IF NOT EXISTS stage TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notify BOOLEAN DEFAULT false;
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMP NOT NULL, used BOOLEAN DEFAULT false, created_at TIMESTAMP DEFAULT NOW());
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS saved_seniors (
  user_id INT REFERENCES users(id) ON DELETE CASCADE, senior_key TEXT NOT NULL, PRIMARY KEY (user_id, senior_key));
`;
