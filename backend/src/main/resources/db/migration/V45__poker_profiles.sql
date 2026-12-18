CREATE TABLE poker_profiles (
    student_id uuid PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    nickname varchar(24),
    avatar bytea CHECK (octet_length(avatar) <= 65536)
);
