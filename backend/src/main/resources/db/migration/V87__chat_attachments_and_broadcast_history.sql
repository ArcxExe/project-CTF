ALTER TABLE chat_broadcasts
    ADD COLUMN IF NOT EXISTS body text,
    ADD COLUMN IF NOT EXISTS audience_label text;

CREATE TABLE chat_message_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id bigint NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    file_name varchar(255) NOT NULL,
    content_type varchar(120) NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes > 0),
    storage_path varchar(512) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_chat_message_attachments_msg ON chat_message_attachments(message_id);
