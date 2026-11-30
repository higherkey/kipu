-- Player feedback sent from the feedback button in each game.
-- No names, emails, IP addresses or recordings are stored here.
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  game_id TEXT NOT NULL,
  game_name TEXT NOT NULL,
  page TEXT NOT NULL DEFAULT '',
  rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 3),
  message TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS feedback_created_at ON feedback (created_at);
