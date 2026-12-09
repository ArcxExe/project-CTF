-- Добавляем версию токена для возможности отзывать JWT (при logout, смене пароля и т.д.)
ALTER TABLE users
    ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN users.token_version IS 'Incremented on logout / password change to invalidate existing JWTs';
