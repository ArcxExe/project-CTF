CREATE TABLE slot_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    version INTEGER NOT NULL DEFAULT 0,
    rules JSONB NOT NULL
);
INSERT INTO slot_config(id, rules) VALUES (1, '{
    "enabled":false, "winChance":30,
    "symbols":{"CHERRY":25,"LEMON":20,"PLUM":18,"ORANGE":14,"GRAPES":10,"MELON":7,"STAR":4,"SEVEN":2},
    "lengths":[85,12,3],
    "limits":{
        "CTF":{"enabled":true,"min":10,"max":100},
        "LAB":{"enabled":true,"min":1,"max":10},
        "KT":{"enabled":true,"min":1,"max":10}
    }
}');

CREATE TABLE slot_rounds (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    competition_id UUID,
    version INTEGER NOT NULL,
    stake_source VARCHAR(20) NOT NULL,
    stake_slot INTEGER,
    stake NUMERIC(12,2) NOT NULL CHECK (stake > 0),
    created_at TIMESTAMPTZ NOT NULL,
    deadline TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL,
    draw JSONB NOT NULL,
    delta NUMERIC(12,2) NOT NULL,
    remaining NUMERIC(12,2) NOT NULL CHECK (remaining >= 0),
    ctf_carry NUMERIC(3,2) NOT NULL CHECK (ctf_carry >= 0 AND ctf_carry < 1),
    transfers JSONB NOT NULL,
    CHECK ((stake_source = 'CTF' AND stake_slot IS NULL)
        OR (stake_source IN ('LAB','KT') AND stake_slot IS NOT NULL AND stake_slot > 0))
);
CREATE INDEX slot_history ON slot_rounds(student_id, created_at DESC);
CREATE INDEX slot_admin_history ON slot_rounds(created_at DESC);
