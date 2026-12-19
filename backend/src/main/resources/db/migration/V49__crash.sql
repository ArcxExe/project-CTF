CREATE TABLE crash_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    version INTEGER NOT NULL DEFAULT 0,
    rules JSONB NOT NULL
);
INSERT INTO crash_config(id, rules) VALUES (1, '{
    "enabled":false, "launchRisk":3, "survival":50, "seconds":6, "cap":10,
    "limits":{
        "CTF":{"enabled":true,"min":10,"max":100},
        "LAB":{"enabled":true,"min":1,"max":10},
        "KT":{"enabled":true,"min":1,"max":10}
    }
}');

CREATE TABLE crash_rounds (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    competition_id UUID,
    version INTEGER NOT NULL,
    stake_source VARCHAR(20) NOT NULL,
    stake_slot INTEGER,
    stake NUMERIC(12,2) NOT NULL CHECK (stake > 0),
    created_at TIMESTAMPTZ NOT NULL,
    deadline TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ,
    rules JSONB NOT NULL,
    crash_at NUMERIC(6,2),
    auto_at NUMERIC(6,2),
    multiplier NUMERIC(6,2),
    outcome VARCHAR(16),
    delta NUMERIC(12,2),
    remaining NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (remaining >= 0),
    transfers JSONB NOT NULL,
    CHECK ((finished_at IS NULL) = (delta IS NULL) AND (finished_at IS NULL) = (outcome IS NULL)),
    CHECK ((stake_source = 'CTF' AND stake_slot IS NULL)
        OR (stake_source IN ('LAB','KT') AND stake_slot IS NOT NULL AND stake_slot > 0))
);
CREATE UNIQUE INDEX crash_one_open ON crash_rounds(student_id) WHERE finished_at IS NULL;
CREATE INDEX crash_due ON crash_rounds(deadline) WHERE finished_at IS NULL;
CREATE INDEX crash_history ON crash_rounds(student_id, created_at DESC);
CREATE INDEX crash_admin_history ON crash_rounds(created_at DESC);
