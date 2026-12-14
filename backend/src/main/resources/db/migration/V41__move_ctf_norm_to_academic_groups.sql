ALTER TABLE academic_groups ADD COLUMN ctf_norm INTEGER;

UPDATE academic_groups
SET ctf_norm = COALESCE(
    (SELECT cs.ctf_norm FROM course_settings cs WHERE cs.id = 1 AND cs.ctf_norm >= 1 AND cs.ctf_norm <= 100000),
    40
)
WHERE ctf_norm IS NULL;

ALTER TABLE academic_groups
    ALTER COLUMN ctf_norm SET DEFAULT 40,
    ALTER COLUMN ctf_norm SET NOT NULL,
    ADD CONSTRAINT chk_academic_groups_ctf_norm CHECK (ctf_norm >= 1 AND ctf_norm <= 100000);

DROP TABLE IF EXISTS course_settings;
