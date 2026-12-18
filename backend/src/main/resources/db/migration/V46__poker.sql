CREATE TABLE poker_settings (
    id smallint PRIMARY KEY CHECK (id=1),
    revision bigint NOT NULL DEFAULT 0,
    config jsonb NOT NULL
);
INSERT INTO poker_settings(id,config) VALUES (1,
 '{"enabled":false,"ctf":10,"lab":100,"kt":100,"blind":10,"seconds":30,"groups":[],"practiceOnly":false}');
CREATE TABLE poker_tables (
    id uuid PRIMARY KEY,
    state jsonb NOT NULL,
    expires bigint NOT NULL
);
CREATE INDEX poker_expiry ON poker_tables(expires);
CREATE TABLE poker_wallets (
    student_id uuid PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    room uuid REFERENCES poker_tables(id),
    wallet jsonb NOT NULL
);
CREATE INDEX poker_room ON poker_wallets(room);
CREATE TABLE poker_ledger (
    id bigserial PRIMARY KEY,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    event text NOT NULL,
    delta bigint NOT NULL,
    balance bigint NOT NULL,
    detail jsonb NOT NULL
);
CREATE INDEX poker_history ON poker_ledger(student_id,id DESC);
CREATE TABLE poker_settings_log (
    id bigserial PRIMARY KEY, actor uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    config jsonb NOT NULL
);
