CREATE TABLE IF NOT EXISTS ai_support_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    provider VARCHAR(32) NOT NULL DEFAULT 'OPENROUTER'
        CHECK (provider IN ('OPENROUTER', 'GEMINI', 'OPENAI_COMPATIBLE')),
    api_base_url VARCHAR(500),
    api_key_encrypted TEXT,
    api_key_masked VARCHAR(64),
    model VARCHAR(150) NOT NULL DEFAULT 'deepseek/deepseek-chat',
    system_prompt TEXT NOT NULL,
    include_student_progress BOOLEAN NOT NULL DEFAULT TRUE,
    include_grading_scale BOOLEAN NOT NULL DEFAULT TRUE,
    include_ctf_tasks BOOLEAN NOT NULL DEFAULT TRUE,
    include_materials BOOLEAN NOT NULL DEFAULT TRUE,
    daily_message_limit INTEGER NOT NULL DEFAULT 30
        CHECK (daily_message_limit BETWEEN 1 AND 500),
    max_history_messages INTEGER NOT NULL DEFAULT 10
        CHECK (max_history_messages BETWEEN 0 AND 40),
    max_message_length INTEGER NOT NULL DEFAULT 2000
        CHECK (max_message_length BETWEEN 100 AND 8000),
    max_context_chars INTEGER NOT NULL DEFAULT 6000
        CHECK (max_context_chars BETWEEN 1000 AND 24000),
    last_error TEXT,
    last_error_at TIMESTAMPTZ,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ai_support_settings (id, system_prompt)
VALUES (
    1,
    'Ты — дружелюбный ИИ-помощник студентов по учебному курсу CTF. Отвечай на русском языке, кратко, точно и по делу. Помогай ориентироваться в правилах курса, текущей успеваемости, шкале оценивания, учебных материалах и подходах к решению CTF-заданий: давай наводящие подсказки и объясняй концепции, но не выдавай готовые флаги и ответы тестов.'
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ai_chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(16) NOT NULL CHECK (role IN ('USER', 'ASSISTANT')),
    content TEXT NOT NULL,
    provider VARCHAR(32),
    model VARCHAR(150),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cleared_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_user_active
    ON ai_chat_messages (user_id, created_at DESC)
    WHERE cleared_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_user_role_created
    ON ai_chat_messages (user_id, role, created_at DESC);
