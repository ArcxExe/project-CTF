-- Preserve odds and enabled state. Existing flights retain their launch-time rules.
UPDATE crash_config
SET rules = rules || '{"minCashout":1.30,"dailyLimit":30}'::jsonb, version = version + 1;

ALTER TABLE crash_rounds ADD COLUMN ctf_carry NUMERIC(3,2) NOT NULL DEFAULT 0
    CHECK (ctf_carry >= 0 AND ctf_carry < 1);
