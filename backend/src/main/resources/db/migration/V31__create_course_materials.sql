CREATE TABLE course_materials (
    id UUID PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    category VARCHAR(30) NOT NULL DEFAULT 'OTHER',
    visibility_scope VARCHAR(20) NOT NULL DEFAULT 'ALL',
    flow_id UUID REFERENCES academic_flows(id) ON DELETE CASCADE,
    group_id UUID REFERENCES academic_groups(id) ON DELETE CASCADE,
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    original_filename VARCHAR(255) NOT NULL,
    stored_path VARCHAR(512) NOT NULL,
    content_type VARCHAR(150) NOT NULL,
    file_size BIGINT NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_course_materials_category
        CHECK (category IN ('COURSE_OVERVIEW', 'LECTURE', 'LAB', 'OTHER')),
    CONSTRAINT chk_course_materials_scope
        CHECK (
            (visibility_scope = 'ALL' AND flow_id IS NULL AND group_id IS NULL) OR
            (visibility_scope = 'STREAM' AND flow_id IS NOT NULL AND group_id IS NULL) OR
            (visibility_scope = 'GROUP' AND flow_id IS NULL AND group_id IS NOT NULL)
        ),
    CONSTRAINT chk_course_materials_file_size
        CHECK (file_size > 0)
);

CREATE INDEX idx_course_materials_scope_published
    ON course_materials (is_published, visibility_scope, flow_id, group_id);

CREATE INDEX idx_course_materials_category_created
    ON course_materials (category, created_at DESC);
