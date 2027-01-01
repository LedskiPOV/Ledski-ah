CREATE TABLE sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  profile TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
