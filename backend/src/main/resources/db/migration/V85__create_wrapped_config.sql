CREATE TABLE IF NOT EXISTS wrapped_config (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    period_title VARCHAR(120) NOT NULL DEFAULT 'Осень 2026',
    period_from TIMESTAMPTZ,
    period_to TIMESTAMPTZ,
    visibility_scope VARCHAR(20) NOT NULL DEFAULT 'ALL'
        CHECK (visibility_scope IN ('ALL', 'SCOPED')),
    target_flow_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    target_group_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    include_casino BOOLEAN NOT NULL DEFAULT TRUE,
    show_dashboard_banner BOOLEAN NOT NULL DEFAULT TRUE,
    teacher_note VARCHAR(500),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO wrapped_config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS wrapped_telegram_sends (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
