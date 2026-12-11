CREATE TABLE IF NOT EXISTS instagram_editions (
 edition_date TEXT PRIMARY KEY,
 mode TEXT NOT NULL CHECK(mode IN ('pending','video','photo','auto','none')),
 revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at TEXT NOT NULL,
 updated_by TEXT NOT NULL
);
