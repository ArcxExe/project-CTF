ALTER TABLE promo_codes
    ALTER COLUMN value TYPE NUMERIC(8, 2) USING value::NUMERIC(8, 2);

ALTER TABLE promo_codes
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'APPLIED';

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS remaining_value NUMERIC(8, 2) NOT NULL DEFAULT 0.00 CHECK (remaining_value >= 0.00);

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS applied_delta NUMERIC(8, 2);

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS previous_value NUMERIC(8, 2);

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS new_value NUMERIC(8, 2);

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS allocations JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE promo_code_claims
    ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ;

UPDATE promo_code_claims
SET applied_at = claimed_at
WHERE applied_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_promo_code_claims_promo_claimed
    ON promo_code_claims(promo_code_id, claimed_at DESC);

CREATE INDEX IF NOT EXISTS idx_promo_code_claims_student_claimed
    ON promo_code_claims(student_id, claimed_at DESC);
