CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('junior','senior','admin')),
  batch TEXT,
  approved BOOLEAN DEFAULT FALSE,   -- admin approves seniors (Phase 5)
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE profiles (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  target_companies TEXT[] DEFAULT '{}',
  preferred_roles  TEXT[] DEFAULT '{}',
  skills           TEXT[] DEFAULT '{}',
  bio TEXT
);
CREATE TABLE experiences (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT CHECK (kind IN ('work','internship')),
  company TEXT, role TEXT, months INT
);
