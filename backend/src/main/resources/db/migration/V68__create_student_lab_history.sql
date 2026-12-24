CREATE TABLE IF NOT EXISTS student_lab_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    lab_number INTEGER NOT NULL CHECK (lab_number BETWEEN 1 AND 8),
    source VARCHAR(32) NOT NULL,
    old_score NUMERIC(8, 2),
    new_score NUMERIC(8, 2),
    delta NUMERIC(8, 2) NOT NULL DEFAULT 0,
    old_accepted BOOLEAN,
    new_accepted BOOLEAN,
    reason TEXT NOT NULL,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name VARCHAR(120),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_lab_history_student_lab
    ON student_lab_history(student_id, lab_number, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_lab_history_student_created
    ON student_lab_history(student_id, created_at DESC);

-- 1. Backfill: lottery_spins (LOTTERY)
DO $$
BEGIN
    IF to_regclass('public.lottery_spins') IS NOT NULL THEN
        -- 1a. Stake deductions from LAB slot
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            l.student_id,
            l.stake_slot,
            'LOTTERY',
            NULL,
            NULL,
            ROUND(-l.stake_amount, 2),
            'Ставка в лотерее «Додеп»',
            'Система',
            l.created_at
        FROM lottery_spins l
        INNER JOIN students s ON s.id = l.student_id
        WHERE l.stake_source = 'LAB'
          AND l.stake_slot BETWEEN 1 AND 8
          AND COALESCE(l.stake_amount, 0) <> 0;

        -- 1b. Allocations elements where source = 'LAB' or (source IS NULL and reward_type IN ('ADD_LAB', 'SUB_LAB'))
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            l.student_id,
            (elem->>'slot')::int,
            'LOTTERY',
            CASE WHEN elem->>'previousValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'previousValue')::numeric, 2) ELSE NULL END,
            CASE WHEN elem->>'newValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'newValue')::numeric, 2) ELSE NULL END,
            ROUND((elem->>'delta')::numeric, 2),
            CASE
                WHEN l.reward_type = 'SUB_LAB' THEN 'Штраф в лотерее «Додеп»'
                ELSE 'Приз в лотерее «Додеп»'
            END || CASE WHEN COALESCE(l.auto_applied, FALSE) THEN ' (автовыбор)' ELSE '' END,
            'Система',
            COALESCE(l.applied_at, l.created_at)
        FROM lottery_spins l
        INNER JOIN students s ON s.id = l.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(l.allocations) = 'array' THEN l.allocations ELSE '[]'::jsonb END
        ) AS elem
        WHERE (
            elem->>'source' = 'LAB'
            OR (elem->>'source' IS NULL AND l.reward_type IN ('ADD_LAB', 'SUB_LAB'))
        )
          AND (elem->>'slot') ~ '^[1-8]$'
          AND (elem->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (elem->>'delta')::numeric <> 0;

        -- 1c. Fallback for legacy rows with empty allocations
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            l.student_id,
            l.target_slot,
            'LOTTERY',
            l.previous_value,
            l.new_value,
            ROUND(l.applied_delta, 2),
            CASE
                WHEN l.reward_type = 'SUB_LAB' THEN 'Штраф в лотерее «Додеп»'
                ELSE 'Приз в лотерее «Додеп»'
            END || CASE WHEN COALESCE(l.auto_applied, FALSE) THEN ' (автовыбор)' ELSE '' END,
            'Система',
            COALESCE(l.applied_at, l.created_at)
        FROM lottery_spins l
        INNER JOIN students s ON s.id = l.student_id
        WHERE (l.allocations IS NULL OR jsonb_typeof(l.allocations) <> 'array' OR jsonb_array_length(l.allocations) = 0)
          AND l.status = 'APPLIED'
          AND l.reward_type IN ('ADD_LAB', 'SUB_LAB')
          AND l.target_slot BETWEEN 1 AND 8
          AND COALESCE(l.applied_delta, 0) <> 0;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for lottery_spins: %', SQLERRM;
END $$;

-- 2. Backfill: blackjack_rounds (BLACKJACK)
DO $$
BEGIN
    IF to_regclass('public.blackjack_rounds') IS NOT NULL THEN
        -- 2a. Main slot delta = r.delta - sum(transfers.delta)
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            r.stake_slot,
            'BLACKJACK',
            NULL,
            NULL,
            ROUND(
                r.delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ),
            'Блэкджек «Додеп»',
            'Система',
            COALESCE(r.finished_at, r.created_at)
        FROM blackjack_rounds r
        INNER JOIN students s ON s.id = r.student_id
        WHERE r.stake_source = 'LAB'
          AND r.stake_slot BETWEEN 1 AND 8
          AND r.finished_at IS NOT NULL
          AND r.delta IS NOT NULL
          AND ROUND(
                r.delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ) <> 0;

        -- 2b. Transfers elements with source = 'LAB'
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            (elem->>'slot')::int,
            'BLACKJACK',
            CASE WHEN elem->>'previousValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'previousValue')::numeric, 2) ELSE NULL END,
            CASE WHEN elem->>'newValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'newValue')::numeric, 2) ELSE NULL END,
            ROUND((elem->>'delta')::numeric, 2),
            'Блэкджек «Додеп» (перенос остатка)',
            'Система',
            COALESCE(r.finished_at, r.created_at)
        FROM blackjack_rounds r
        INNER JOIN students s ON s.id = r.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
        ) AS elem
        WHERE elem->>'source' = 'LAB'
          AND (elem->>'slot') ~ '^[1-8]$'
          AND (elem->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (elem->>'delta')::numeric <> 0;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for blackjack_rounds: %', SQLERRM;
END $$;

-- 3. Backfill: roulette_spins (ROULETTE, uses total_delta)
DO $$
BEGIN
    IF to_regclass('public.roulette_spins') IS NOT NULL THEN
        -- 3a. Main slot delta = r.total_delta - sum(transfers.delta)
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            r.stake_slot,
            'ROULETTE',
            NULL,
            NULL,
            ROUND(
                r.total_delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ),
            'Рулетка «Додеп»',
            'Система',
            r.created_at
        FROM roulette_spins r
        INNER JOIN students s ON s.id = r.student_id
        WHERE r.stake_source = 'LAB'
          AND r.stake_slot BETWEEN 1 AND 8
          AND r.total_delta IS NOT NULL
          AND ROUND(
                r.total_delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ) <> 0;

        -- 3b. Transfers elements with source = 'LAB'
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            (elem->>'slot')::int,
            'ROULETTE',
            CASE WHEN elem->>'previousValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'previousValue')::numeric, 2) ELSE NULL END,
            CASE WHEN elem->>'newValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'newValue')::numeric, 2) ELSE NULL END,
            ROUND((elem->>'delta')::numeric, 2),
            'Рулетка «Додеп» (перенос остатка)',
            'Система',
            r.created_at
        FROM roulette_spins r
        INNER JOIN students s ON s.id = r.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
        ) AS elem
        WHERE elem->>'source' = 'LAB'
          AND (elem->>'slot') ~ '^[1-8]$'
          AND (elem->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (elem->>'delta')::numeric <> 0;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for roulette_spins: %', SQLERRM;
END $$;

-- 4. Backfill: slot_rounds (SLOTS)
DO $$
BEGIN
    IF to_regclass('public.slot_rounds') IS NOT NULL THEN
        -- 4a. Main slot delta = r.delta - sum(transfers.delta)
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            r.stake_slot,
            'SLOTS',
            NULL,
            NULL,
            ROUND(
                r.delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ),
            'Слоты «Додеп»',
            'Система',
            COALESCE(r.finished_at, r.created_at)
        FROM slot_rounds r
        INNER JOIN students s ON s.id = r.student_id
        WHERE r.stake_source = 'LAB'
          AND r.stake_slot BETWEEN 1 AND 8
          AND r.delta IS NOT NULL
          AND ROUND(
                r.delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ) <> 0;

        -- 4b. Transfers elements with source = 'LAB'
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            (elem->>'slot')::int,
            'SLOTS',
            CASE WHEN elem->>'previousValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'previousValue')::numeric, 2) ELSE NULL END,
            CASE WHEN elem->>'newValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'newValue')::numeric, 2) ELSE NULL END,
            ROUND((elem->>'delta')::numeric, 2),
            'Слоты «Додеп» (перенос остатка)',
            'Система',
            COALESCE(r.finished_at, r.created_at)
        FROM slot_rounds r
        INNER JOIN students s ON s.id = r.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
        ) AS elem
        WHERE elem->>'source' = 'LAB'
          AND (elem->>'slot') ~ '^[1-8]$'
          AND (elem->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (elem->>'delta')::numeric <> 0;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for slot_rounds: %', SQLERRM;
END $$;

-- 5. Backfill: crash_rounds (CRASH)
DO $$
BEGIN
    IF to_regclass('public.crash_rounds') IS NOT NULL THEN
        -- 5a. Main slot delta = r.delta - sum(transfers.delta)
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            r.stake_slot,
            'CRASH',
            NULL,
            NULL,
            ROUND(
                r.delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ),
            'Краш «Додеп»',
            'Система',
            COALESCE(r.finished_at, r.created_at)
        FROM crash_rounds r
        INNER JOIN students s ON s.id = r.student_id
        WHERE r.stake_source = 'LAB'
          AND r.stake_slot BETWEEN 1 AND 8
          AND r.finished_at IS NOT NULL
          AND r.delta IS NOT NULL
          AND ROUND(
                r.delta - COALESCE((
                    SELECT COALESCE(sum(
                        CASE WHEN (t->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (t->>'delta')::numeric ELSE 0 END
                    ), 0)
                    FROM jsonb_array_elements(
                        CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
                    ) AS t
                ), 0),
                2
            ) <> 0;

        -- 5b. Transfers elements with source = 'LAB'
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            r.student_id,
            (elem->>'slot')::int,
            'CRASH',
            CASE WHEN elem->>'previousValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'previousValue')::numeric, 2) ELSE NULL END,
            CASE WHEN elem->>'newValue' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN ROUND((elem->>'newValue')::numeric, 2) ELSE NULL END,
            ROUND((elem->>'delta')::numeric, 2),
            'Краш «Додеп» (перенос остатка)',
            'Система',
            COALESCE(r.finished_at, r.created_at)
        FROM crash_rounds r
        INNER JOIN students s ON s.id = r.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(r.transfers) = 'array' THEN r.transfers ELSE '[]'::jsonb END
        ) AS elem
        WHERE elem->>'source' = 'LAB'
          AND (elem->>'slot') ~ '^[1-8]$'
          AND (elem->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (elem->>'delta')::numeric <> 0;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for crash_rounds: %', SQLERRM;
END $$;

-- 6. Backfill: ctf_drop_openings (DROP)
DO $$
BEGIN
    IF to_regclass('public.ctf_drop_openings') IS NOT NULL THEN
        -- 6a. Case payment from charges ({slot, amount})
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            d.student_id,
            (ch->>'slot')::int,
            'DROP',
            NULL,
            NULL,
            ROUND(-(ch->>'amount')::numeric, 2),
            'Оплата кейса «' || COALESCE(d.title, '') || '» (CTF-drop)',
            'Система',
            d.opened_at
        FROM ctf_drop_openings d
        INNER JOIN students s ON s.id = d.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(d.charges) = 'array' THEN d.charges ELSE '[]'::jsonb END
        ) AS ch
        WHERE d.source = 'LAB'
          AND (ch->>'slot') ~ '^[1-8]$'
          AND (ch->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (ch->>'amount')::numeric <> 0;

        -- 6b. Case payment fallback when charges is empty
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            d.student_id,
            d.source_slot,
            'DROP',
            NULL,
            NULL,
            ROUND(-d.price, 2),
            'Оплата кейса «' || COALESCE(d.title, '') || '» (CTF-drop)',
            'Система',
            d.opened_at
        FROM ctf_drop_openings d
        INNER JOIN students s ON s.id = d.student_id
        WHERE d.source = 'LAB'
          AND (d.charges IS NULL OR jsonb_typeof(d.charges) <> 'array' OR jsonb_array_length(d.charges) = 0)
          AND d.source_slot BETWEEN 1 AND 8
          AND COALESCE(d.price, 0) <> 0;

        -- 6c. Allocations ({slot, delta}) for ADD_LAB / SUB_LAB
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            d.student_id,
            (elem->>'slot')::int,
            'DROP',
            NULL,
            NULL,
            ROUND((elem->>'delta')::numeric, 2),
            'Приз кейса «' || COALESCE(d.title, '') || '» (CTF-drop)',
            'Система',
            d.opened_at
        FROM ctf_drop_openings d
        INNER JOIN students s ON s.id = d.student_id
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(d.allocations) = 'array' THEN d.allocations ELSE '[]'::jsonb END
        ) AS elem
        WHERE d.prize IN ('ADD_LAB', 'SUB_LAB')
          AND (elem->>'slot') ~ '^[1-8]$'
          AND (elem->>'delta') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (elem->>'delta')::numeric <> 0;

        -- 6d. Full credit prize (LAB_MAX)
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, new_accepted, reason, actor_name, created_at)
        SELECT
            d.student_id,
            d.target,
            'DROP',
            NULL,
            NULL,
            ROUND(COALESCE(d.gained, 0), 2),
            TRUE,
            'Полный зачёт из кейса «' || COALESCE(d.title, '') || '» (CTF-drop)',
            'Система',
            d.opened_at
        FROM ctf_drop_openings d
        INNER JOIN students s ON s.id = d.student_id
        WHERE d.prize = 'LAB_MAX'
          AND NOT d.pending
          AND d.target BETWEEN 1 AND 8;

        -- 6e. Single lab reset (LAB_ONE) - do not guess LAB_ALL / BOTH_ALL
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, new_accepted, reason, actor_name, created_at)
        SELECT
            d.student_id,
            d.target,
            'DROP',
            NULL,
            NULL,
            ROUND(-COALESCE(d.lost, 0), 2),
            FALSE,
            'Обнуление ЛР из кейса «' || COALESCE(d.title, '') || '» (CTF-drop)',
            'Система',
            d.opened_at
        FROM ctf_drop_openings d
        INNER JOIN students s ON s.id = d.student_id
        WHERE d.prize = 'LAB_ONE'
          AND NOT d.pending
          AND d.target BETWEEN 1 AND 8;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for ctf_drop_openings: %', SQLERRM;
END $$;

-- 7. Backfill: poker_ledger (POKER)
DO $$
BEGIN
    IF to_regclass('public.poker_ledger') IS NOT NULL THEN
        INSERT INTO student_lab_history (student_id, lab_number, source, old_score, new_score, delta, reason, actor_name, created_at)
        SELECT
            p.student_id,
            substring(p.detail->>'title' FROM '^ЛР ([1-8])$')::int,
            'POKER',
            NULL,
            NULL,
            ROUND(
                CASE
                    WHEN p.event = 'DEPOSIT' THEN -(p.detail->>'points')::numeric
                    ELSE (p.detail->>'points')::numeric
                END,
                2
            ),
            CASE
                WHEN p.event = 'DEPOSIT' THEN 'Обмен баллов ЛР на фишки покера'
                WHEN p.event = 'RETURN' THEN 'Возврат взноса из покера в ЛР'
                ELSE 'Вывод выигрыша из покера в ЛР'
            END,
            'Система',
            p.created_at
        FROM poker_ledger p
        INNER JOIN students s ON s.id = p.student_id
        WHERE p.event IN ('DEPOSIT', 'RETURN', 'PROFIT')
          AND jsonb_typeof(p.detail) = 'object'
          AND (p.detail->>'title') ~ '^ЛР [1-8]$'
          AND (p.detail->>'points') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND (p.detail->>'points')::numeric > 0;
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'student_lab_history backfill skipped for poker_ledger: %', SQLERRM;
END $$;
