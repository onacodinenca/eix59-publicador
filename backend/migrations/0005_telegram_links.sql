CREATE TABLE IF NOT EXISTS telegram_link_requests (
 editor_id TEXT PRIMARY KEY REFERENCES editors(id),
 actor TEXT NOT NULL,
 code_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
