ALTER TABLE academic_groups
    ADD COLUMN study_year smallint CHECK (study_year BETWEEN 1 AND 12),
    ADD COLUMN chat_teacher_id uuid REFERENCES users(id) ON DELETE SET NULL;

-- Bootstrap installations with exactly one active staff account. Further assignments are explicit.
UPDATE academic_groups SET chat_teacher_id = (
    SELECT (array_agg(id))[1] FROM users
    WHERE role IN ('INSTRUCTOR', 'ADMIN') AND status = 'ACTIVE' HAVING count(*) = 1
);

CREATE TABLE chat_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    account_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_read bigint NOT NULL DEFAULT 0,
    teacher_read bigint NOT NULL DEFAULT 0,
    pinned boolean NOT NULL DEFAULT false,
    resolved boolean NOT NULL DEFAULT false,
    UNIQUE (student_id, account_id, teacher_id)
);

-- Shared authorization boundary for the inbox, history, notifications and replies.
CREATE VIEW chat_roster AS
SELECT s.id AS student_id, s.user_id AS account_id, t.id AS teacher_id,
       concat_ws(' ', s.last_name, s.first_name, nullif(s.middle_name,'')) AS full_name,
       s.student_code, a.username AS account_name, t.username AS teacher_name,
       g.id AS group_id, g.name AS group_name, g.study_year, f.name AS flow_name,
       s.pair_number, g.max_labs, c.id AS conversation_id, c.pinned, c.resolved,
       coalesce(c.student_read,0) AS student_read, coalesce(c.teacher_read,0) AS teacher_read
FROM students s JOIN users a ON a.id=s.user_id AND a.status='ACTIVE' AND a.role='STUDENT'
JOIN academic_groups g ON g.id=s.group_id
JOIN users t ON t.id=g.chat_teacher_id AND t.status='ACTIVE' AND t.role IN ('ADMIN','INSTRUCTOR')
LEFT JOIN academic_flows f ON f.id=g.flow_id
LEFT JOIN chat_conversations c ON (c.student_id,c.account_id,c.teacher_id)=(s.id,a.id,t.id)
WHERE s.status NOT IN ('BLOCKED','PENDING_BINDING_VERIFICATION');

CREATE TABLE chat_messages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id uuid NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    from_teacher boolean NOT NULL,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 3000),
    sent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    telegram_chat bigint,
    telegram_message bigint,
    UNIQUE (telegram_chat, telegram_message)
);
CREATE INDEX chat_timeline ON chat_messages(conversation_id,id DESC) INCLUDE (from_teacher);

CREATE TABLE chat_telegram_links (
    teacher_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    chat_id bigint UNIQUE CHECK (chat_id > 0),
    token uuid UNIQUE,
    expires_at timestamptz,
    pending_chat bigint,
    enabled boolean NOT NULL DEFAULT true,
    include_profile boolean NOT NULL DEFAULT true,
    include_text boolean NOT NULL DEFAULT true
);
CREATE TABLE chat_telegram_queue (
    message_id bigint PRIMARY KEY REFERENCES chat_messages(id) ON DELETE CASCADE,
    chat_id bigint NOT NULL REFERENCES chat_telegram_links(chat_id) ON DELETE CASCADE,
    available_at timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 0,
    telegram_message bigint,
    UNIQUE (chat_id,telegram_message)
);
CREATE INDEX chat_telegram_pending ON chat_telegram_queue(available_at) WHERE telegram_message IS NULL;
