-- Per-category Telegram notification preferences (used by students; teachers keep include_profile/include_text).
ALTER TABLE chat_telegram_links
    ADD COLUMN notify_chat boolean NOT NULL DEFAULT true,
    ADD COLUMN notify_grades boolean NOT NULL DEFAULT true,
    ADD COLUMN notify_events boolean NOT NULL DEFAULT true;

-- Outbox queue for platform notifications (grades, labs, quizzes, materials, competitions, system) delivered to students.
CREATE TABLE telegram_notification_queue (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notification_id uuid UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chat_id bigint NOT NULL REFERENCES chat_telegram_links(chat_id) ON DELETE CASCADE,
    type varchar(64) NOT NULL,
    title varchar(255) NOT NULL,
    body text,
    link varchar(512),
    available_at timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 0,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_telegram_notification_pending
    ON telegram_notification_queue(available_at, id)
    WHERE sent_at IS NULL;
