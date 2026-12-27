CREATE TABLE IF NOT EXISTS student_notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    site_toasts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_tests BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_ctf BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_labs BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_kt BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_ctf_score BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_exam BOOLEAN NOT NULL DEFAULT TRUE,
    site_toast_materials BOOLEAN NOT NULL DEFAULT FALSE,
    site_toast_chat BOOLEAN NOT NULL DEFAULT TRUE,
    tg_tests BOOLEAN NOT NULL DEFAULT TRUE,
    tg_ctf BOOLEAN NOT NULL DEFAULT TRUE,
    tg_labs BOOLEAN NOT NULL DEFAULT TRUE,
    tg_kt BOOLEAN NOT NULL DEFAULT TRUE,
    tg_ctf_score BOOLEAN NOT NULL DEFAULT TRUE,
    tg_exam BOOLEAN NOT NULL DEFAULT TRUE,
    tg_materials BOOLEAN NOT NULL DEFAULT TRUE,
    tg_chat BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Soft-migrate existing student Telegram preferences.
INSERT INTO student_notification_preferences (
    user_id,
    tg_chat,
    tg_tests,
    tg_labs,
    tg_kt,
    tg_ctf_score,
    tg_exam,
    tg_ctf,
    tg_materials
)
SELECT
    u.id,
    l.notify_chat,
    l.notify_grades,
    l.notify_grades,
    l.notify_grades,
    l.notify_grades,
    l.notify_grades,
    l.notify_events,
    l.notify_events
FROM chat_telegram_links l
JOIN users u ON u.id = l.teacher_id
WHERE u.role = 'STUDENT'
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS competition_notification_dispatches (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    event_type VARCHAR(64) NOT NULL,
    target_time TIMESTAMPTZ NOT NULL,
    dispatched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, event_type, target_time)
);

-- Seed markers for already-active/started competitions to prevent backfill spam.
INSERT INTO competition_notification_dispatches (competition_id, event_type, target_time)
SELECT
    c.id,
    'COMPETITION_OPENED',
    COALESCE(c.start_date, c.created_at)
FROM competitions c
WHERE c.status = 'ACTIVE'
  AND (c.start_date IS NULL OR c.start_date <= NOW())
ON CONFLICT (competition_id, event_type, target_time) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_notifications_user_type_created
    ON notifications (user_id, type, created_at DESC);
