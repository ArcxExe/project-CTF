ALTER TABLE course_materials DROP CONSTRAINT IF EXISTS chk_course_materials_category;

ALTER TABLE course_materials ALTER COLUMN category TYPE VARCHAR(100);

CREATE TABLE ctf_task_materials (
    task_id UUID NOT NULL REFERENCES ctf_tasks(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES course_materials(id) ON DELETE CASCADE,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (task_id, material_id)
);

CREATE INDEX idx_ctf_task_materials_task_order
    ON ctf_task_materials (task_id, sort_order);

CREATE INDEX idx_ctf_task_materials_material_id
    ON ctf_task_materials (material_id);
