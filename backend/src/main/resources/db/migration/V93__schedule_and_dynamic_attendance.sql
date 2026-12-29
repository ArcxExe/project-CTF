-- Dynamic per-group lecture/practice counts, SELF_MARKED attendance status, and class schedule.

ALTER TABLE academic_groups
    ADD COLUMN IF NOT EXISTS lectures_count INTEGER NOT NULL DEFAULT 8 CHECK (lectures_count BETWEEN 1 AND 30),
    ADD COLUMN IF NOT EXISTS practices_count INTEGER NOT NULL DEFAULT 8 CHECK (practices_count BETWEEN 1 AND 30);

ALTER TABLE student_attendance
    ADD COLUMN IF NOT EXISTS self_marked_at TIMESTAMPTZ;

DO $$
DECLARE
    rec RECORD;
BEGIN
    IF to_regclass('public.student_attendance') IS NOT NULL THEN
        FOR rec IN
            SELECT c.conname
            FROM pg_constraint c
            WHERE c.conrelid = 'public.student_attendance'::regclass
              AND c.contype = 'c'
              AND (
                  pg_get_constraintdef(c.oid) ILIKE '%cycle_number%'
                  OR pg_get_constraintdef(c.oid) ILIKE '%status%'
              )
        LOOP
            EXECUTE format('ALTER TABLE public.student_attendance DROP CONSTRAINT %I', rec.conname);
        END LOOP;

        ALTER TABLE public.student_attendance
            ADD CONSTRAINT chk_student_attendance_cycle_number CHECK (cycle_number BETWEEN 1 AND 30),
            ADD CONSTRAINT chk_student_attendance_status CHECK (status IN ('PRESENT', 'ABSENT', 'EXCUSED', 'SELF_MARKED'));
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS schedule_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope VARCHAR(20) NOT NULL DEFAULT 'GROUP' CHECK (scope IN ('GROUP', 'STREAM')),
    group_id UUID REFERENCES academic_groups(id) ON DELETE CASCADE,
    flow_id UUID REFERENCES academic_flows(id) ON DELETE CASCADE,
    session_type VARCHAR(20) NOT NULL CHECK (session_type IN ('LECTURE', 'PRACTICE')),
    cycle_number INTEGER NOT NULL CHECK (cycle_number BETWEEN 1 AND 30),
    title VARCHAR(200) NOT NULL,
    location VARCHAR(255),
    description TEXT,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_schedule_sessions_time CHECK (ends_at > starts_at),
    CONSTRAINT chk_schedule_sessions_target CHECK (
        (scope = 'GROUP' AND group_id IS NOT NULL AND flow_id IS NULL)
        OR (scope = 'STREAM' AND flow_id IS NOT NULL AND group_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_schedule_sessions_group_starts
    ON schedule_sessions (group_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS idx_schedule_sessions_flow_starts
    ON schedule_sessions (flow_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS idx_schedule_sessions_time_range
    ON schedule_sessions (starts_at, ends_at);

CREATE TABLE IF NOT EXISTS schedule_session_materials (
    session_id UUID NOT NULL REFERENCES schedule_sessions(id) ON DELETE CASCADE,
    material_id UUID NOT NULL REFERENCES course_materials(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (session_id, material_id)
);

CREATE INDEX IF NOT EXISTS idx_schedule_session_materials_material_id
    ON schedule_session_materials (material_id);

ALTER TABLE student_notification_preferences
    ADD COLUMN IF NOT EXISTS site_toast_schedule BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS tg_schedule BOOLEAN NOT NULL DEFAULT TRUE;
