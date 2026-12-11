-- Isolated OAuth state. Never include this table in history or export endpoints.
CREATE TABLE IF NOT EXISTS x_oauth_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 encrypted_tokens TEXT,
 refresh_lock TEXT,
 locked_at TEXT,
 updated_at TEXT
);
INSERT OR IGNORE INTO x_oauth_state(id) VALUES(1);
