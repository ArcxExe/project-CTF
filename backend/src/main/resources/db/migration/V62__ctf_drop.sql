CREATE TABLE ctf_drop_config (
    id smallint PRIMARY KEY CHECK (id = 1),
    revision integer NOT NULL DEFAULT 0,
    enabled boolean NOT NULL DEFAULT false,
    cases jsonb NOT NULL DEFAULT '[]'
);
INSERT INTO ctf_drop_config (id) VALUES (1);

CREATE TABLE ctf_drop_openings (
    id bigserial PRIMARY KEY,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    opened_at timestamptz NOT NULL,
    box_id uuid NOT NULL,
    title text NOT NULL,
    theme text NOT NULL,
    source text NOT NULL,
    source_slot integer,
    price numeric(12,2) NOT NULL,
    prize text NOT NULL,
    target integer,
    pending boolean NOT NULL,
    lost numeric(12,2) NOT NULL,
    gained numeric(12,2) NOT NULL DEFAULT 0,
    old_grade integer,
    new_grade integer,
    revision integer NOT NULL
);
CREATE INDEX ctf_drop_history ON ctf_drop_openings(student_id, id DESC);
CREATE UNIQUE INDEX ctf_drop_choice ON ctf_drop_openings(student_id) WHERE pending;
CREATE INDEX ctf_drop_feed ON ctf_drop_openings(id DESC)
    WHERE new_grade > coalesce(old_grade,0) OR (target IS NOT NULL AND prize IN ('LAB_MAX','KT_MAX'));
