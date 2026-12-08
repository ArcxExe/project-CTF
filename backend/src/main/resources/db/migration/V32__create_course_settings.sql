CREATE TABLE IF NOT EXISTS course_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    ctf_norm INTEGER NOT NULL DEFAULT 40 CHECK (ctf_norm >= 1 AND ctf_norm <= 100000),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO course_settings (id, ctf_norm)
VALUES (1, 40)
ON CONFLICT (id) DO NOTHING;
