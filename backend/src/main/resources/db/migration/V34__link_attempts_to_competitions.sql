ALTER TABLE attempts
    ADD COLUMN IF NOT EXISTS competition_id UUID REFERENCES competitions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_attempts_competition_id ON attempts(competition_id);

UPDATE attempts a
SET competition_id = matched.competition_id
FROM (
    SELECT DISTINCT ON (a2.id)
        a2.id AS attempt_id,
        ct.competition_id
    FROM attempts a2
    JOIN competition_tasks ct ON ct.task_id = a2.task_id
    JOIN competitions c ON c.id = ct.competition_id
    WHERE a2.competition_id IS NULL
    ORDER BY
        a2.id,
        CASE
            WHEN (c.start_date IS NULL OR a2.submitted_at >= c.start_date)
             AND (c.end_date IS NULL OR a2.submitted_at <= c.end_date) THEN 0
            ELSE 1
        END,
        CASE c.status
            WHEN 'ACTIVE' THEN 0
            WHEN 'COMPLETED' THEN 1
            ELSE 2
        END,
        c.start_date DESC NULLS LAST,
        c.created_at DESC NULLS LAST,
        c.id
) matched
WHERE a.id = matched.attempt_id;

DELETE FROM attempts a
WHERE a.competition_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM competition_tasks ct WHERE ct.task_id = a.task_id)
  AND NOT EXISTS (SELECT 1 FROM test_tasks tt WHERE tt.task_id = a.task_id);

ALTER TABLE score_adjustments DROP CONSTRAINT IF EXISTS score_adjustments_competition_id_fkey;
ALTER TABLE score_adjustments
    ADD CONSTRAINT score_adjustments_competition_id_fkey
    FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE;
