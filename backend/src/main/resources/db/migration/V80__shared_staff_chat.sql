-- Independent restrictions compose: a more specific switch cannot bypass another restriction.
CREATE TABLE chat_policy (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    student_writing boolean NOT NULL DEFAULT true
);
INSERT INTO chat_policy DEFAULT VALUES;
ALTER TABLE academic_groups ADD COLUMN student_writing boolean NOT NULL DEFAULT true;
ALTER TABLE students ADD COLUMN student_writing boolean NOT NULL DEFAULT true;

CREATE FUNCTION chat_is_staff(uid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT FROM users WHERE id=uid AND status='ACTIVE' AND role IN ('ADMIN','INSTRUCTOR'))
$$;

CREATE TABLE chat_staff_state (
    conversation_id uuid REFERENCES chat_conversations ON DELETE CASCADE,
    staff_id uuid REFERENCES users ON DELETE CASCADE,
    read_through bigint NOT NULL DEFAULT 0,
    pinned boolean NOT NULL DEFAULT false,
    PRIMARY KEY (conversation_id, staff_id)
);
INSERT INTO chat_staff_state(conversation_id,staff_id,read_through,pinned)
SELECT id,teacher_id,teacher_read,pinned FROM chat_conversations;

ALTER TABLE chat_messages ADD COLUMN author_id uuid REFERENCES users ON DELETE SET NULL;
UPDATE chat_messages m SET author_id=c.teacher_id
FROM chat_conversations c
WHERE m.conversation_id=c.id AND m.from_teacher;

-- Keep the existing conversation key. A missing assignment must not hide a group from staff.
-- Only an explicit, active assignment is eligible for Telegram notifications.
CREATE OR REPLACE VIEW chat_roster AS
SELECT s.id AS student_id, s.user_id AS account_id, t.id AS teacher_id,
       concat_ws(' ', s.last_name, s.first_name, nullif(s.middle_name,'')) AS full_name,
       s.student_code, a.username AS account_name, t.username AS teacher_name,
       g.id AS group_id, g.name AS group_name, g.study_year, f.name AS flow_name,
       s.pair_number, g.max_labs, c.id AS conversation_id, c.pinned, c.resolved,
       coalesce(c.student_read,0) AS student_read, coalesce(c.teacher_read,0) AS teacher_read,
       (p.student_writing AND g.student_writing AND s.student_writing) AS student_can_write,
       CASE WHEN t.id=g.chat_teacher_id THEN t.id END AS notification_teacher
FROM students s JOIN users a ON a.id=s.user_id AND a.status='ACTIVE' AND a.role='STUDENT'
JOIN academic_groups g ON g.id=s.group_id
CROSS JOIN chat_policy p
JOIN LATERAL (
    SELECT id, username FROM users WHERE status='ACTIVE' AND role IN ('ADMIN','INSTRUCTOR')
    ORDER BY (id=g.chat_teacher_id) DESC NULLS LAST, (role='ADMIN') DESC, id LIMIT 1
) t ON true
LEFT JOIN academic_flows f ON f.id=g.flow_id
LEFT JOIN chat_conversations c ON (c.student_id,c.account_id,c.teacher_id)=(s.id,a.id,t.id)
WHERE s.status NOT IN ('BLOCKED','PENDING_BINDING_VERIFICATION');
