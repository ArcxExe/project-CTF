CREATE TABLE IF NOT EXISTS audit_retention_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    retention_days INT NOT NULL DEFAULT 180 CHECK (retention_days >= 1 AND retention_days <= 3650),
    last_cleanup_at TIMESTAMPTZ,
    last_deleted_count BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO audit_retention_settings (id, auto_cleanup_enabled, retention_days)
VALUES (1, FALSE, 180)
ON CONFLICT (id) DO NOTHING;
