CREATE TABLE ctf_task_hints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES ctf_tasks(id) ON DELETE CASCADE,
    sort_order int NOT NULL DEFAULT 0,
    title varchar(120) NOT NULL,
    body text NOT NULL,
    penalty_points int NOT NULL DEFAULT 0 CHECK (penalty_points >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_ctf_task_hints_task_order ON ctf_task_hints(task_id, sort_order, created_at);

CREATE TABLE student_task_hint_unlocks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hint_id uuid NOT NULL REFERENCES ctf_task_hints(id) ON DELETE CASCADE,
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    unlocked_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(hint_id, student_id)
);

CREATE INDEX idx_student_task_hint_unlocks_student ON student_task_hint_unlocks(student_id);
