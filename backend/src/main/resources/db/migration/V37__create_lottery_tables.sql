CREATE TABLE IF NOT EXISTS lottery_config (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    title VARCHAR(200) NOT NULL DEFAULT 'Додеп',
    description TEXT,
    accept_ctf BOOLEAN NOT NULL DEFAULT TRUE,
    min_bet_ctf INTEGER NOT NULL DEFAULT 10 CHECK (min_bet_ctf >= 1 AND min_bet_ctf <= 100000),
    accept_lab BOOLEAN NOT NULL DEFAULT TRUE,
    min_bet_lab NUMERIC(6, 2) NOT NULL DEFAULT 2.00 CHECK (min_bet_lab > 0 AND min_bet_lab <= 143),
    accept_kt BOOLEAN NOT NULL DEFAULT TRUE,
    min_bet_kt NUMERIC(6, 2) NOT NULL DEFAULT 2.00 CHECK (min_bet_kt > 0 AND min_bet_kt <= 100),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lottery_rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label VARCHAR(120) NOT NULL,
    reward_type VARCHAR(30) NOT NULL CHECK (reward_type IN (
        'ADD_CTF', 'SUB_CTF', 'ADD_LAB', 'SUB_LAB', 'ADD_KT', 'SUB_KT', 'EXAM_GRADE'
    )),
    reward_value NUMERIC(8, 2) NOT NULL CHECK (reward_value > 0),
    weight NUMERIC(8, 2) NOT NULL CHECK (weight > 0),
    color VARCHAR(20) NOT NULL DEFAULT '#3b82f6',
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lottery_spins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    stake_source VARCHAR(20) NOT NULL CHECK (stake_source IN ('CTF', 'LAB', 'KT')),
    stake_slot INTEGER,
    stake_amount NUMERIC(8, 2) NOT NULL CHECK (stake_amount > 0),
    reward_id UUID REFERENCES lottery_rewards(id) ON DELETE SET NULL,
    reward_label VARCHAR(120) NOT NULL,
    reward_type VARCHAR(30) NOT NULL CHECK (reward_type IN (
        'ADD_CTF', 'SUB_CTF', 'ADD_LAB', 'SUB_LAB', 'ADD_KT', 'SUB_KT', 'EXAM_GRADE'
    )),
    reward_value NUMERIC(8, 2) NOT NULL CHECK (reward_value > 0),
    reward_color VARCHAR(20) NOT NULL DEFAULT '#3b82f6',
    status VARCHAR(20) NOT NULL CHECK (status IN ('PENDING_TARGET', 'APPLIED')),
    target_slot INTEGER,
    applied_delta NUMERIC(8, 2),
    previous_value NUMERIC(8, 2),
    new_value NUMERIC(8, 2),
    target_deadline_at TIMESTAMPTZ,
    auto_applied BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    applied_at TIMESTAMPTZ,
    CONSTRAINT chk_lottery_spins_stake_slot CHECK (
        (stake_source = 'CTF' AND stake_slot IS NULL)
        OR (stake_source = 'LAB' AND stake_slot BETWEEN 1 AND 8)
        OR (stake_source = 'KT' AND stake_slot BETWEEN 1 AND 4)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lottery_spins_one_pending_per_student
    ON lottery_spins(student_id)
    WHERE status = 'PENDING_TARGET';

CREATE INDEX IF NOT EXISTS idx_lottery_spins_student_created
    ON lottery_spins(student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lottery_spins_created
    ON lottery_spins(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lottery_spins_pending_deadline
    ON lottery_spins(status, target_deadline_at)
    WHERE status = 'PENDING_TARGET';

INSERT INTO lottery_config (id, enabled, title, description, accept_ctf, min_bet_ctf, accept_lab, min_bet_lab, accept_kt, min_bet_kt)
VALUES (
    1,
    FALSE,
    'Додеп',
    'Испытайте удачу: поставьте баллы CTF, лабораторных или КТ и крутите колесо.',
    TRUE,
    10,
    TRUE,
    2.00,
    TRUE,
    2.00
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO lottery_rewards (label, reward_type, reward_value, weight, color, sort_order, active)
SELECT v.label, v.reward_type, v.reward_value, v.weight, v.color, v.sort_order, TRUE
FROM (
    VALUES
        ('+5 баллов CTF', 'ADD_CTF', 5.00, 25.00, '#10b981', 0),
        ('+3 балла к ЛР', 'ADD_LAB', 3.00, 20.00, '#3b82f6', 1),
        ('+3 балла к КТ', 'ADD_KT', 3.00, 20.00, '#8b5cf6', 2),
        ('−3 балла CTF', 'SUB_CTF', 3.00, 15.00, '#f59e0b', 3),
        ('−2 балла к ЛР', 'SUB_LAB', 2.00, 15.00, '#ef4444', 4),
        ('Оценка за экзамен: 5', 'EXAM_GRADE', 5.00, 5.00, '#ec4899', 5)
) AS v(label, reward_type, reward_value, weight, color, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM lottery_rewards);
