-- Thread support. Existing records remain valid.
ALTER TABLE drafts ADD COLUMN publication_format TEXT NOT NULL DEFAULT 'single' CHECK(publication_format IN ('single','auto','manual'));
ALTER TABLE drafts ADD COLUMN thread_breaks_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(thread_breaks_json));
ALTER TABLE publications ADD COLUMN publication_format TEXT NOT NULL DEFAULT 'single' CHECK(publication_format IN ('single','auto','manual'));
ALTER TABLE publications ADD COLUMN thread_state TEXT NOT NULL DEFAULT 'legacy' CHECK(thread_state IN ('legacy','processing','partial','complete','failed','uncertain'));
CREATE TABLE publication_posts (
 publication_id TEXT NOT NULL REFERENCES publications(id),
 position INTEGER NOT NULL CHECK(position>=1),
 final_text TEXT NOT NULL,
 has_episode_link INTEGER NOT NULL CHECK(has_episode_link IN (0,1)),
 status TEXT NOT NULL CHECK(status IN ('pending','sending','sent','failed','uncertain')),
 x_post_id TEXT UNIQUE,
 reply_to_x_post_id TEXT,
 sent_at TEXT,
 error TEXT,
 PRIMARY KEY(publication_id,position),
 CHECK(has_episode_link=0 OR position=1),
 CHECK(status<>'sent' OR x_post_id IS NOT NULL)
);
CREATE INDEX publication_posts_status ON publication_posts(publication_id,status,position);
ALTER TABLE event_log ADD COLUMN publication_id TEXT REFERENCES publications(id);
ALTER TABLE event_log ADD COLUMN post_position INTEGER;
