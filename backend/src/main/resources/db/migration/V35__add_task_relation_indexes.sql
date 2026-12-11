-- V35: Add indexes for reverse task relation lookups and competition/test status filtering
CREATE INDEX IF NOT EXISTS idx_competition_tasks_task_id ON competition_tasks(task_id);
CREATE INDEX IF NOT EXISTS idx_test_tasks_task_id ON test_tasks(task_id);
CREATE INDEX IF NOT EXISTS idx_competitions_status ON competitions(status);
CREATE INDEX IF NOT EXISTS idx_tests_status ON tests(status);
