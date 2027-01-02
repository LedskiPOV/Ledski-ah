CREATE TABLE investment_events (
  scope TEXT NOT NULL,
  install TEXT NOT NULL,
  seq INTEGER NOT NULL,
  item INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('buy','sale','manual','remove')),
  at INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  cost INTEGER NOT NULL,
  proceeds INTEGER NOT NULL,
  details TEXT,
  PRIMARY KEY(scope, install, seq)
);
CREATE INDEX investment_history ON investment_events(scope, at DESC, install, seq DESC);
