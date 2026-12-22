CREATE TABLE slot_history_clears (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    admin_view BOOLEAN NOT NULL,
    cleared_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, admin_view)
);

UPDATE slot_config
SET rules = jsonb_set(rules, '{table,levels,speedPercent}', '100'::jsonb),
    version = version + 1;
