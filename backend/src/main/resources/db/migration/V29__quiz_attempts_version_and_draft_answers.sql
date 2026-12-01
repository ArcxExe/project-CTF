-- V29: Add optimistic locking version, server-side draft_answers, and timeout flag to quiz_attempts (#72)

ALTER TABLE quiz_attempts
    ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS draft_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS auto_closed_by_timeout BOOLEAN NOT NULL DEFAULT FALSE;
