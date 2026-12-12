-- Convert legacy exam_score (0-100) to direct 2-5 academic grade and enforce range check
UPDATE students
SET exam_score = CASE
    WHEN exam_score < 2 THEN 2
    WHEN exam_score <= 5 THEN exam_score
    WHEN exam_score < 50 THEN 2
    WHEN exam_score < 70 THEN 3
    WHEN exam_score < 85 THEN 4
    ELSE 5
END
WHERE exam_score IS NOT NULL
  AND (exam_score < 2 OR exam_score > 5);

ALTER TABLE students
    DROP CONSTRAINT IF EXISTS chk_students_exam_score_grade;
ALTER TABLE students
    ADD CONSTRAINT chk_students_exam_score_grade
    CHECK (exam_score IS NULL OR (exam_score >= 2 AND exam_score <= 5));
