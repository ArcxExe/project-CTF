ALTER TABLE users ADD COLUMN chat_display_name varchar(64);

CREATE INDEX chat_conversation_authors ON chat_messages(conversation_id, author_id)
    WHERE author_id IS NOT NULL;
