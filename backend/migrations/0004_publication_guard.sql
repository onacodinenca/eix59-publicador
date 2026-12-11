-- Exactly one new-engine attempt per edition. Legacy history is left intact.
CREATE UNIQUE INDEX IF NOT EXISTS one_engine_attempt_per_edition
ON publications(edition_date) WHERE thread_state <> 'legacy';
