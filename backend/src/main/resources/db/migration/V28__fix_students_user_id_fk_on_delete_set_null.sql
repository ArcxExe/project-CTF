-- V28: Change students.user_id foreign key from ON DELETE CASCADE to ON DELETE SET NULL (#46)
-- Student profiles are independent academic records (user_id became nullable in V8);
-- deleting a User row must detach the account rather than cascading deletion of grades/history.

DO $$
DECLARE
    fk_rec RECORD;
BEGIN
    IF to_regclass('students') IS NOT NULL THEN
        FOR fk_rec IN
            SELECT c.conname
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
            WHERE c.conrelid = 'students'::regclass
              AND c.contype = 'f'
              AND array_length(c.conkey, 1) = 1
              AND a.attname = 'user_id'
        LOOP
            EXECUTE format('ALTER TABLE students DROP CONSTRAINT %I', fk_rec.conname);
        END LOOP;

        ALTER TABLE students
            ADD CONSTRAINT fk_students_user_id
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;
