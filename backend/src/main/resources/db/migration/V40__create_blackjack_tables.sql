CREATE TABLE IF NOT EXISTS blackjack_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    dealer_edge INTEGER NOT NULL DEFAULT 0 CHECK (dealer_edge BETWEEN 0 AND 100),
    limits JSONB NOT NULL
);

INSERT INTO blackjack_config (id, limits) VALUES (1, '{
    "CTF": {"enabled":true, "min":10, "max":100},
    "LAB": {"enabled":true, "min":2, "max":10},
    "KT":  {"enabled":true, "min":2, "max":10}
}') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS blackjack_rounds (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    competition_id UUID,
    stake_source VARCHAR(20) NOT NULL,
    stake_slot INTEGER,
    stake NUMERIC(10,2) NOT NULL CHECK (stake > 0),
    stake_limit NUMERIC(10,2) NOT NULL CHECK (stake_limit >= stake),
    dealer_edge INTEGER NOT NULL CHECK (dealer_edge BETWEEN 0 AND 100),
    board JSONB NOT NULL,
    version INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    deadline TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ,
    delta NUMERIC(10,2),
    CHECK ((finished_at IS NULL) = (delta IS NULL)),
    CHECK ((stake_source = 'CTF' AND stake_slot IS NULL)
        OR (stake_source = 'LAB' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 8)
        OR (stake_source = 'KT' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 4))
);

CREATE UNIQUE INDEX IF NOT EXISTS blackjack_one_open ON blackjack_rounds(student_id) WHERE finished_at IS NULL;
CREATE INDEX IF NOT EXISTS blackjack_due ON blackjack_rounds(deadline) WHERE finished_at IS NULL;
CREATE INDEX IF NOT EXISTS blackjack_history ON blackjack_rounds(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS blackjack_admin_history ON blackjack_rounds(created_at DESC);

-- Clearing a personal view must not remove the rounds behind academic score changes.
CREATE TABLE IF NOT EXISTS blackjack_history_clears (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    admin_view BOOLEAN NOT NULL,
    cleared_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, admin_view)
);
