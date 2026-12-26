ALTER TABLE tests
    ADD COLUMN IF NOT EXISTS show_answers_after_submit BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS answers_visible_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 1;

ALTER TABLE quiz_attempts
    ADD COLUMN IF NOT EXISTS attempt_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE quiz_attempts
    DROP CONSTRAINT IF EXISTS uq_quiz_attempts_quiz_student;

CREATE UNIQUE INDEX IF NOT EXISTS uq_quiz_attempts_in_progress
    ON quiz_attempts (quiz_id, student_id)
    WHERE status = 'IN_PROGRESS';

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_student
    ON quiz_attempts (quiz_id, student_id);

CREATE TABLE IF NOT EXISTS test_student_attempt_grants (
    id UUID PRIMARY KEY,
    test_id UUID NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    extra_attempts INTEGER NOT NULL DEFAULT 0 CHECK (extra_attempts >= 0),
    granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_test_student_attempt_grant UNIQUE (test_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_test_student_attempt_grants_test_id
    ON test_student_attempt_grants (test_id);

CREATE INDEX IF NOT EXISTS idx_test_student_attempt_grants_student_id
    ON test_student_attempt_grants (student_id);
