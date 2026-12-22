CREATE TABLE poker_chat (
    id bigserial PRIMARY KEY,
    table_id uuid NOT NULL REFERENCES poker_tables(id) ON DELETE CASCADE,
    sent_at bigint NOT NULL,
    seat_key uuid NOT NULL,
    nickname text NOT NULL,
    body varchar(300) NOT NULL
);
CREATE INDEX poker_chat_by_table ON poker_chat(table_id, id DESC);
