-- A receipt is also the idempotency key for a retry after a lost response.
CREATE TABLE chat_broadcasts (
    id uuid PRIMARY KEY,
    teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    via_telegram boolean NOT NULL,
    delivered integer NOT NULL CHECK (delivered > 0),
    sent_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE chat_messages ADD COLUMN broadcast_id uuid REFERENCES chat_broadcasts(id);
CREATE UNIQUE INDEX chat_broadcast_once ON chat_messages(broadcast_id, conversation_id)
    WHERE broadcast_id IS NOT NULL;
CREATE INDEX chat_personal_timeline ON chat_messages(conversation_id, id DESC)
    INCLUDE (from_teacher) WHERE broadcast_id IS NULL;

-- At most one short-lived draft for each linked private chat. Never reuse it after unlink.
CREATE TABLE chat_broadcast_drafts (
    chat_id bigint PRIMARY KEY REFERENCES chat_telegram_links(chat_id) ON DELETE CASCADE,
    id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    audience text NOT NULL,
    recipients text NOT NULL,
    body text,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '15 minutes'
);
