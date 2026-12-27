-- Preserve broadcast history when a staff user is removed; avoid FK 23503 on chat_messages.broadcast_id.
ALTER TABLE chat_broadcasts ALTER COLUMN teacher_id DROP NOT NULL;
ALTER TABLE chat_broadcasts DROP CONSTRAINT chat_broadcasts_teacher_id_fkey;
ALTER TABLE chat_broadcasts
    ADD CONSTRAINT chat_broadcasts_teacher_id_fkey
    FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE chat_messages DROP CONSTRAINT chat_messages_broadcast_id_fkey;
ALTER TABLE chat_messages
    ADD CONSTRAINT chat_messages_broadcast_id_fkey
    FOREIGN KEY (broadcast_id) REFERENCES chat_broadcasts(id) ON DELETE SET NULL;

-- Do not silently cascade-delete shared staff conversations when a staff account is removed.
ALTER TABLE chat_conversations DROP CONSTRAINT chat_conversations_teacher_id_fkey;
ALTER TABLE chat_conversations
    ADD CONSTRAINT chat_conversations_teacher_id_fkey
    FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE RESTRICT;

-- Track failed Telegram link confirmation attempts to prevent brute-force guessing.
ALTER TABLE chat_telegram_links
    ADD COLUMN failed_confirm_attempts integer NOT NULL DEFAULT 0;

-- Remove dead c.pinned column and stabilize unassigned fallback ordering (created_at ASC, id ASC)
-- so creating a new ADMIN cannot hide existing conversations in unassigned groups.
DROP VIEW chat_roster;
CREATE VIEW chat_roster AS
SELECT s.id AS student_id, s.user_id AS account_id, t.id AS teacher_id,
       concat_ws(' ', s.last_name, s.first_name, nullif(s.middle_name,'')) AS full_name,
       s.student_code, a.username AS account_name, t.username AS teacher_name,
       g.id AS group_id, g.name AS group_name, g.study_year, f.name AS flow_name,
       s.pair_number, g.max_labs, c.id AS conversation_id, c.resolved,
       coalesce(c.student_read,0) AS student_read, coalesce(c.teacher_read,0) AS teacher_read,
       (p.student_writing AND g.student_writing AND s.student_writing) AS student_can_write,
       CASE WHEN t.id=g.chat_teacher_id THEN t.id END AS notification_teacher
FROM students s JOIN users a ON a.id=s.user_id AND a.status='ACTIVE' AND a.role='STUDENT'
JOIN academic_groups g ON g.id=s.group_id
CROSS JOIN chat_policy p
JOIN LATERAL (
    SELECT id, username FROM users WHERE status='ACTIVE' AND role IN ('ADMIN','INSTRUCTOR')
    ORDER BY (id=g.chat_teacher_id) DESC NULLS LAST, (role='ADMIN') DESC, created_at ASC, id ASC LIMIT 1
) t ON true
LEFT JOIN academic_flows f ON f.id=g.flow_id
LEFT JOIN chat_conversations c ON (c.student_id,c.account_id,c.teacher_id)=(s.id,a.id,t.id)
WHERE s.status NOT IN ('BLOCKED','PENDING_BINDING_VERIFICATION');

-- Supporting indexes for active staff lookup, user deletion checks, and student rate limiting.
CREATE INDEX IF NOT EXISTS idx_users_active_staff
    ON users(role, created_at, id) WHERE status = 'ACTIVE' AND role IN ('ADMIN', 'INSTRUCTOR');
CREATE INDEX IF NOT EXISTS idx_chat_conversations_account_id
    ON chat_conversations(account_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversations_teacher_id
    ON chat_conversations(teacher_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_student_rate
    ON chat_messages(conversation_id, sent_at DESC) WHERE NOT from_teacher;
