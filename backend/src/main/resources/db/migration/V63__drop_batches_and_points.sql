ALTER TABLE ctf_drop_openings
    ADD COLUMN batch_id uuid,
    ADD COLUMN amount numeric(12,2),
    ADD COLUMN allocations jsonb NOT NULL DEFAULT '[]';

-- All the choices in one paid batch survive reloads. The student lock serializes batches.
DROP INDEX ctf_drop_choice;
CREATE INDEX ctf_drop_pending ON ctf_drop_openings(student_id,id) WHERE pending;
DROP INDEX ctf_drop_feed;
