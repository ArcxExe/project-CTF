ALTER TABLE roulette_spins
    ADD COLUMN version INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN remaining NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (remaining >= 0),
    ADD COLUMN transfers JSONB NOT NULL DEFAULT '[]'::jsonb;
