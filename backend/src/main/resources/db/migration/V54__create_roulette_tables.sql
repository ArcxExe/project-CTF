CREATE TABLE IF NOT EXISTS roulette_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    house_edge INTEGER NOT NULL DEFAULT 0 CHECK (house_edge BETWEEN 0 AND 100),
    limits JSONB NOT NULL
);

INSERT INTO roulette_config (id, limits) VALUES (1, '{
    "CTF": {"enabled":true, "min":10, "max":100},
    "LAB": {"enabled":true, "min":2, "max":10},
    "KT":  {"enabled":true, "min":2, "max":10}
}') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS roulette_spins (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    competition_id UUID,
    stake_source VARCHAR(20) NOT NULL,
    stake_slot INTEGER,
    total_stake NUMERIC(10,2) NOT NULL CHECK (total_stake > 0),
    stake_limit NUMERIC(10,2) NOT NULL CHECK (stake_limit >= total_stake),
    house_edge INTEGER NOT NULL CHECK (house_edge BETWEEN 0 AND 100),
    pocket VARCHAR(3) NOT NULL,
    rigged BOOLEAN NOT NULL DEFAULT FALSE,
    total_delta NUMERIC(10,2) NOT NULL,
    bets JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    CHECK ((stake_source = 'CTF' AND stake_slot IS NULL)
        OR (stake_source = 'LAB' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 8)
        OR (stake_source = 'KT' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 4))
);

CREATE INDEX IF NOT EXISTS roulette_student_history ON roulette_spins(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS roulette_admin_history ON roulette_spins(created_at DESC);

CREATE TABLE IF NOT EXISTS roulette_history_clears (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    admin_view BOOLEAN NOT NULL,
    cleared_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, admin_view)
);