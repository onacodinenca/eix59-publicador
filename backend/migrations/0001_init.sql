-- Eix 59 · D1 migration 0001
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS editors (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, telegram_chat_id TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS shifts (
 edition_date TEXT PRIMARY KEY, editor_id TEXT NOT NULL REFERENCES editors(id)
);
CREATE TABLE IF NOT EXISTS drafts (
 edition_date TEXT PRIMARY KEY, editor_name TEXT NOT NULL, editor_id TEXT REFERENCES editors(id),
 scheduled_time TEXT NOT NULL DEFAULT '19:30', headlines_json TEXT NOT NULL CHECK(json_valid(headlines_json)),
 status TEXT NOT NULL CHECK(status IN ('draft','scheduled','processing','published','failed','uncertain')),
 revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS publications (
 id TEXT PRIMARY KEY, edition_date TEXT NOT NULL REFERENCES drafts(edition_date),
 editor_name TEXT NOT NULL, headlines_json TEXT NOT NULL CHECK(json_valid(headlines_json)),
 final_text TEXT, episode_url TEXT, x_post_id TEXT UNIQUE, x_post_url TEXT,
 status TEXT NOT NULL CHECK(status IN ('published','failed','uncertain')),
 error TEXT, attempted_at TEXT NOT NULL, published_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_published_edition ON publications(edition_date) WHERE status='published';
CREATE TABLE IF NOT EXISTS event_log (
 id TEXT PRIMARY KEY, edition_date TEXT, actor TEXT NOT NULL, source TEXT NOT NULL,
 level TEXT NOT NULL CHECK(level IN ('info','warning','error')), action TEXT NOT NULL,
 message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS event_date ON event_log(edition_date,created_at);
CREATE TABLE IF NOT EXISTS reminder_deliveries (
 edition_date TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('first','second','failure')),
 destination TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','sent','failed','uncertain')),
 created_at TEXT NOT NULL, sent_at TEXT, telegram_message_id TEXT,
 PRIMARY KEY(edition_date,kind)
);
