ALTER TABLE competitions
    ADD COLUMN IF NOT EXISTS visibility_scope VARCHAR(20) NOT NULL DEFAULT 'ALL';

ALTER TABLE competitions
    DROP CONSTRAINT IF EXISTS chk_competitions_visibility_scope;

ALTER TABLE competitions
    ADD CONSTRAINT chk_competitions_visibility_scope
        CHECK (visibility_scope IN ('ALL', 'TARGETED'));

CREATE TABLE IF NOT EXISTS competition_flows (
    competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    flow_id UUID NOT NULL REFERENCES academic_flows(id) ON DELETE CASCADE,
    PRIMARY KEY (competition_id, flow_id)
);

CREATE INDEX IF NOT EXISTS idx_competition_flows_flow_id ON competition_flows(flow_id);

CREATE TABLE IF NOT EXISTS competition_groups (
    competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES academic_groups(id) ON DELETE CASCADE,
    PRIMARY KEY (competition_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_competition_groups_group_id ON competition_groups(group_id);

ALTER TABLE tests
    ADD COLUMN IF NOT EXISTS visibility_scope VARCHAR(20) NOT NULL DEFAULT 'ALL';

ALTER TABLE tests
    DROP CONSTRAINT IF EXISTS chk_tests_visibility_scope;

ALTER TABLE tests
    ADD CONSTRAINT chk_tests_visibility_scope
        CHECK (visibility_scope IN ('ALL', 'TARGETED'));

CREATE TABLE IF NOT EXISTS test_flows (
    test_id UUID NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    flow_id UUID NOT NULL REFERENCES academic_flows(id) ON DELETE CASCADE,
    PRIMARY KEY (test_id, flow_id)
);

CREATE INDEX IF NOT EXISTS idx_test_flows_flow_id ON test_flows(flow_id);

CREATE TABLE IF NOT EXISTS test_groups (
    test_id UUID NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES academic_groups(id) ON DELETE CASCADE,
    PRIMARY KEY (test_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_test_groups_group_id ON test_groups(group_id);
