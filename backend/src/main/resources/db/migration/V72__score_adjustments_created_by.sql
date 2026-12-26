ALTER TABLE score_adjustments
    ADD COLUMN IF NOT EXISTS created_by_user_id UUID;
