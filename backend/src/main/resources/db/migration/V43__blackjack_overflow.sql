ALTER TABLE blackjack_rounds
    ADD COLUMN remaining numeric(14,2) NOT NULL DEFAULT 0 CHECK (remaining >= 0),
    ADD COLUMN transfers jsonb NOT NULL DEFAULT '[]'::jsonb;
