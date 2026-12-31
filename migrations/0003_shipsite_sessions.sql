CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_token_hash ON shipsite_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_user_sub ON shipsite_sessions (user_sub);
