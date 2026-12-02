-- V30: Add students.version, student_binding_requests table, and case-insensitive UNIQUE indexes on users and academic_groups (#52, #96, #97, #100)

-- 1. Optimistic locking version column on students (#97)
ALTER TABLE students
    ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 0;

-- 2. Dedicated pending binding requests table (#52)
CREATE TABLE IF NOT EXISTS student_binding_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_student_binding_requests_user_id UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_student_binding_requests_student_status
    ON student_binding_requests (student_id, status);

CREATE INDEX IF NOT EXISTS idx_student_binding_requests_status_created
    ON student_binding_requests (status, created_at DESC);

-- Migrate any legacy PENDING_BINDING_VERIFICATION rows out of students.user_id into student_binding_requests
INSERT INTO student_binding_requests (student_id, user_id, status, created_at, updated_at)
SELECT s.id, s.user_id, 'PENDING', COALESCE(s.created_at, NOW()), COALESCE(s.updated_at, NOW())
FROM students s
WHERE s.status = 'PENDING_BINDING_VERIFICATION'
  AND s.user_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

UPDATE students
SET user_id = NULL,
    status = 'ACTIVE'
WHERE status = 'PENDING_BINDING_VERIFICATION';

-- 3. Normalize users.email and users.username and create case-insensitive unique indexes (#96, #100)
WITH ranked_emails AS (
    SELECT id,
           LOWER(TRIM(email)) AS norm_email,
           ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(email)) ORDER BY created_at ASC, id ASC) AS rn
    FROM users
)
UPDATE users u
SET email = CASE
    WHEN r.rn = 1 THEN r.norm_email
    ELSE LEFT(SPLIT_PART(r.norm_email, '@', 1), 60) || '+dup' || r.rn || '-' || LEFT(REPLACE(u.id::text, '-', ''), 6) || '@' || COALESCE(NULLIF(SPLIT_PART(r.norm_email, '@', 2), ''), 'dup.local')
END
FROM ranked_emails r
WHERE u.id = r.id
  AND (u.email <> r.norm_email OR r.rn > 1);

WITH sanitized_usernames AS (
    SELECT id,
           created_at,
           CASE
               WHEN LENGTH(REGEXP_REPLACE(LOWER(TRIM(username)), '[^a-z0-9_.-]', '_', 'g')) < 3
                   THEN 'user_' || REGEXP_REPLACE(LOWER(TRIM(username)), '[^a-z0-9_.-]', '_', 'g')
               ELSE REGEXP_REPLACE(LOWER(TRIM(username)), '[^a-z0-9_.-]', '_', 'g')
           END AS clean_username
    FROM users
),
ranked_usernames AS (
    SELECT id,
           clean_username,
           ROW_NUMBER() OVER (PARTITION BY clean_username ORDER BY created_at ASC, id ASC) AS rn
    FROM sanitized_usernames
)
UPDATE users u
SET username = CASE
    WHEN r.rn = 1 THEN LEFT(r.clean_username, 50)
    ELSE LEFT(r.clean_username, 38) || '_d' || r.rn || '_' || LEFT(REPLACE(u.id::text, '-', ''), 4)
END
FROM ranked_usernames r
WHERE u.id = r.id
  AND (u.username <> LEFT(r.clean_username, 50) OR r.rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
    ON users (LOWER(email));

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower
    ON users (LOWER(username));

-- 4. Deduplicate and normalize academic_groups.name and enforce case-insensitive UNIQUE (#100)
WITH ranked_groups AS (
    SELECT id,
           FIRST_VALUE(id) OVER (PARTITION BY LOWER(TRIM(name)) ORDER BY created_at ASC, id ASC) AS keep_id,
           ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(name)) ORDER BY created_at ASC, id ASC) AS rn
    FROM academic_groups
),
dups AS (
    SELECT id AS dup_id, keep_id
    FROM ranked_groups
    WHERE rn > 1
)
UPDATE students s
SET group_id = d.keep_id
FROM dups d
WHERE s.group_id = d.dup_id;

WITH ranked_groups AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(name)) ORDER BY created_at ASC, id ASC) AS rn
    FROM academic_groups
)
DELETE FROM academic_groups g
USING ranked_groups r
WHERE g.id = r.id
  AND r.rn > 1;

UPDATE academic_groups
SET name = TRIM(name)
WHERE name <> TRIM(name);

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_groups_name_lower
    ON academic_groups (LOWER(name));
