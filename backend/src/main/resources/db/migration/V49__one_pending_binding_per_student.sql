-- One active registration claim per student. Rejecting the request deletes the row and frees the code/token.
-- If this index cannot be created, duplicate PENDING rows must be resolved first.
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_binding_requests_one_pending
    ON student_binding_requests (student_id)
    WHERE status = 'PENDING';
