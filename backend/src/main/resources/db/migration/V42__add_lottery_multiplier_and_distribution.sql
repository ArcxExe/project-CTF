ALTER TABLE lottery_spins
    ADD COLUMN IF NOT EXISTS stake_multiplier NUMERIC(10, 2) NOT NULL DEFAULT 1.00 CHECK (stake_multiplier >= 1.00),
    ADD COLUMN IF NOT EXISTS remaining_value NUMERIC(8, 2) NOT NULL DEFAULT 0.00 CHECK (remaining_value >= 0.00),
    ADD COLUMN IF NOT EXISTS allocations JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE lottery_spins
SET remaining_value = CASE
    WHEN status = 'PENDING_TARGET' THEN reward_value
    ELSE 0.00
END
WHERE remaining_value = 0.00 AND status = 'PENDING_TARGET';
