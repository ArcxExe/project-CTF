ALTER TABLE academic_groups
    ADD COLUMN IF NOT EXISTS kt_count INTEGER NOT NULL DEFAULT 4 CHECK (kt_count BETWEEN 1 AND 12),
    ADD COLUMN IF NOT EXISTS lab_configs JSONB,
    ADD COLUMN IF NOT EXISTS kt_configs JSONB;

CREATE TABLE IF NOT EXISTS student_kt_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    kt_number INTEGER NOT NULL CHECK (kt_number BETWEEN 1 AND 12),
    score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    manual_override BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (student_id, kt_number)
);

CREATE INDEX IF NOT EXISTS idx_student_kt_scores_student_id ON student_kt_scores(student_id);

-- Backfill existing kt1..kt4 values into student_kt_scores
INSERT INTO student_kt_scores (student_id, kt_number, score, manual_override)
SELECT id, 1, kt1, kt1_manual_override FROM students WHERE kt1 <> 0 OR kt1_manual_override = TRUE
ON CONFLICT (student_id, kt_number) DO NOTHING;

INSERT INTO student_kt_scores (student_id, kt_number, score, manual_override)
SELECT id, 2, kt2, kt2_manual_override FROM students WHERE kt2 <> 0 OR kt2_manual_override = TRUE
ON CONFLICT (student_id, kt_number) DO NOTHING;

INSERT INTO student_kt_scores (student_id, kt_number, score, manual_override)
SELECT id, 3, kt3, kt3_manual_override FROM students WHERE kt3 <> 0 OR kt3_manual_override = TRUE
ON CONFLICT (student_id, kt_number) DO NOTHING;

INSERT INTO student_kt_scores (student_id, kt_number, score, manual_override)
SELECT id, 4, kt4, kt4_manual_override FROM students WHERE kt4 <> 0 OR kt4_manual_override = TRUE
ON CONFLICT (student_id, kt_number) DO NOTHING;

-- Widen CHECK constraints for lab_number / stake_slot safely across PostgreSQL auto-named constraints
DO $$
DECLARE
    rec RECORD;
BEGIN
    -- student_lab_history.lab_number: 1..8 -> 1..20
    IF to_regclass('public.student_lab_history') IS NOT NULL THEN
        FOR rec IN
            SELECT c.conname
            FROM pg_constraint c
            WHERE c.conrelid = 'public.student_lab_history'::regclass
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ILIKE '%lab_number%'
        LOOP
            EXECUTE format('ALTER TABLE public.student_lab_history DROP CONSTRAINT %I', rec.conname);
        END LOOP;
        ALTER TABLE public.student_lab_history
            ADD CONSTRAINT chk_student_lab_history_lab_number CHECK (lab_number BETWEEN 1 AND 20);
    END IF;

    -- lottery_spins.stake_slot: LAB 1..20, KT 1..12
    IF to_regclass('public.lottery_spins') IS NOT NULL THEN
        FOR rec IN
            SELECT c.conname
            FROM pg_constraint c
            WHERE c.conrelid = 'public.lottery_spins'::regclass
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ILIKE '%stake_slot%'
        LOOP
            EXECUTE format('ALTER TABLE public.lottery_spins DROP CONSTRAINT %I', rec.conname);
        END LOOP;
        ALTER TABLE public.lottery_spins
            ADD CONSTRAINT chk_lottery_spins_stake_slot CHECK (
                (stake_source = 'CTF' AND stake_slot IS NULL)
                OR (stake_source = 'LAB' AND stake_slot BETWEEN 1 AND 20)
                OR (stake_source = 'KT' AND stake_slot BETWEEN 1 AND 12)
            );
    END IF;

    -- blackjack_rounds.stake_slot: LAB 1..20, KT 1..12
    IF to_regclass('public.blackjack_rounds') IS NOT NULL THEN
        FOR rec IN
            SELECT c.conname
            FROM pg_constraint c
            WHERE c.conrelid = 'public.blackjack_rounds'::regclass
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ILIKE '%stake_slot%'
        LOOP
            EXECUTE format('ALTER TABLE public.blackjack_rounds DROP CONSTRAINT %I', rec.conname);
        END LOOP;
        ALTER TABLE public.blackjack_rounds
            ADD CONSTRAINT chk_blackjack_rounds_stake_slot CHECK (
                (stake_source = 'CTF' AND stake_slot IS NULL)
                OR (stake_source = 'LAB' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 20)
                OR (stake_source = 'KT' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 12)
            );
    END IF;

    -- roulette_spins.stake_slot: LAB 1..20, KT 1..12
    IF to_regclass('public.roulette_spins') IS NOT NULL THEN
        FOR rec IN
            SELECT c.conname
            FROM pg_constraint c
            WHERE c.conrelid = 'public.roulette_spins'::regclass
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ILIKE '%stake_slot%'
        LOOP
            EXECUTE format('ALTER TABLE public.roulette_spins DROP CONSTRAINT %I', rec.conname);
        END LOOP;
        ALTER TABLE public.roulette_spins
            ADD CONSTRAINT chk_roulette_spins_stake_slot CHECK (
                (stake_source = 'CTF' AND stake_slot IS NULL)
                OR (stake_source = 'LAB' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 20)
                OR (stake_source = 'KT' AND stake_slot IS NOT NULL AND stake_slot BETWEEN 1 AND 12)
            );
    END IF;
END $$;
