-- Resolve the default once per group. Adding another admin later must not move existing chats.
CREATE FUNCTION chat_default_teacher() RETURNS uuid
LANGUAGE sql STABLE AS $$
    SELECT (array_agg(id))[1] FROM users
    WHERE role = 'ADMIN' AND status = 'ACTIVE'
    HAVING count(*) = 1
$$;

ALTER TABLE academic_groups ALTER COLUMN chat_teacher_id SET DEFAULT chat_default_teacher();
UPDATE academic_groups SET chat_teacher_id = DEFAULT WHERE chat_teacher_id IS NULL;
