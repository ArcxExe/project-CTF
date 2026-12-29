ALTER TABLE chat_telegram_links
    ADD COLUMN IF NOT EXISTS delivery_error VARCHAR(64),
    ADD COLUMN IF NOT EXISTS delivery_error_at TIMESTAMPTZ;

ALTER TABLE student_notification_preferences
    ADD COLUMN IF NOT EXISTS quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS quiet_hours_start SMALLINT NOT NULL DEFAULT 23
        CHECK (quiet_hours_start BETWEEN 0 AND 23),
    ADD COLUMN IF NOT EXISTS quiet_hours_end SMALLINT NOT NULL DEFAULT 8
        CHECK (quiet_hours_end BETWEEN 0 AND 23);
