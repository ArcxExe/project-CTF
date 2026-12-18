ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS login_locked_until TIMESTAMPTZ;

UPDATE users
SET password_changed_at = date_trunc('milliseconds', COALESCE(created_at, NOW()))
WHERE password_changed_at IS NULL;

ALTER TABLE users
    ALTER COLUMN password_changed_at SET DEFAULT date_trunc('milliseconds', NOW()),
    ALTER COLUMN password_changed_at SET NOT NULL;
