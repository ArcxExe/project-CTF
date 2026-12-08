CREATE TABLE IF NOT EXISTS student_task_opens (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    task_id UUID NOT NULL REFERENCES ctf_tasks(id) ON DELETE CASCADE,
    first_opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_student_task_opens_student_task UNIQUE (student_id, task_id)
);

CREATE INDEX IF NOT EXISTS idx_student_task_opens_student_id ON student_task_opens(student_id);
CREATE INDEX IF NOT EXISTS idx_student_task_opens_task_id ON student_task_opens(task_id);
