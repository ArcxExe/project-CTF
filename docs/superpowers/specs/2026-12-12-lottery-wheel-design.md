# Lottery Wheel («Додеп») — Design Specification

## 1. Intent & Goals
Provide an optional, instructor-configurable lottery wheel (**«Додеп»**) where:
- **Admins / Instructors** (`/admin/lottery`) can enable/disable the wheel for students, configure accepted stake sources (`CTF`, `LAB` 1–8, `KT` 1–4) with per-source minimum bets, manage reward sectors (type, value, weight/chance, color, order), and view/manage the spin history log.
- **Students** (`/participant/lottery`, linked in sidebar as **«Додеп»**) can inspect rewards and probabilities, see their available points across CTF, Labs (ЛР 1–8), and KT (КТ 1–4), choose a stake source and amount (without going negative), spin the wheel, and apply rewards or penalties to a specific lab/KT with max-cap and non-negative enforcement.

### Non-Goals
- Multiple simultaneous wheels.
- Modifying online `QuizAttempt` records directly (tests are represented by KT 1–4 slots).
- Allowing `EXAM_GRADE` to lower a student's final grade below their cumulative grade (`max(cumulativeGrade, examGrade)` remains unchanged).
- Automatic rollback of already-applied spins.

### Anti-Goals
- Client-side RNG or trusting client-submitted reward results.
- Double-spending or negative balances via concurrent spin requests.
- Dodging `SUB_LAB` / `SUB_KT` penalties by closing the tab or picking a `0`-point slot.
- Promoting `StudentLab.isAccepted` from `false` to `true` without instructor defense.

## 2. Selected Approach
**Approach 1 — Dedicated `lottery` module + direct transactional integration** with `ScoreAdjustment`, `StudentLab` / `LabScoreService`, `Student.kt1..kt4`, `Student.examScore`, `AuditService`, `LeaderboardService`, and `AcademicResetService`.

## 3. Data Model (`V37__create_lottery_tables.sql`)
- **`lottery_config`** (singleton `id = 1`):
  - `enabled` (default `false`), `title` (`'Додеп'`), `description`
  - `accept_ctf`, `min_bet_ctf` (`>= 1`, default `10`)
  - `accept_lab`, `min_bet_lab` (`> 0`, default `2.00`)
  - `accept_kt`, `min_bet_kt` (`> 0`, default `2.00`)
  - `updated_by`, `updated_at`
- **`lottery_rewards`** (seeded with 6 starter sectors):
  - `id`, `label`, `reward_type` (`ADD_CTF`, `SUB_CTF`, `ADD_LAB`, `SUB_LAB`, `ADD_KT`, `SUB_KT`, `EXAM_GRADE`), `reward_value`, `weight`, `color` (`#RRGGBB`), `sort_order`, `active`, `created_at`, `updated_at`.
- **`lottery_spins`**:
  - `id`, `student_id` (`ON DELETE CASCADE`), `stake_source` (`CTF`/`LAB`/`KT`), `stake_slot` (`1..8` / `1..4` / `NULL`), `stake_amount`
  - `reward_id` (`ON DELETE SET NULL`) + snapshot (`reward_label`, `reward_type`, `reward_value`, `reward_color`)
  - `status` (`PENDING_TARGET` | `APPLIED`), `target_slot`, `applied_delta`, `previous_value`, `new_value`, `target_deadline_at`, `auto_applied`, `created_at`, `applied_at`
  - Partial unique index `uq_lottery_spins_one_pending_per_student` on `lottery_spins(student_id) WHERE status = 'PENDING_TARGET'`.

## 4. Business Rules & Edge Cases
- **Eligibility & Locking:** Linked student not in `PENDING_BINDING_VERIFICATION`, `BLOCKED`, or `DISQUALIFIED`. `spin` and `applyPendingTarget` acquire `PESSIMISTIC_WRITE` on `Student` (`findByIdWithLock`). Server-side `SecureRandom` selects active rewards by weight.
- **Stakes:**
  - `CTF`: computed via `StudentScoreCalculator` (same scope/activeComp/claims/adjustments as `GradebookService`), deducted via negative `ScoreAdjustment`.
  - `LAB (1..8)`: deducted from `StudentLab.score` (`>= stakeAmount`), proportional `rawScore`/`defenseScore` recalculation, `accepted` demoted if `< 40%` of `spec.maxTotal()`, `LabScore` updated (preserving `manual_score_override` if set).
  - `KT (1..4)`: computed via `KtScoreCalculator.computeStudentKt`, deducted from `student.ktX`, sets `ktXManualOverride = true`.
- **Rewards:**
  - `ADD_CTF`: positive `ScoreAdjustment`.
  - `SUB_CTF`: clamped to `min(postStakeCtf, rewardValue)` (no negative debt).
  - `EXAM_GRADE (2..5)`: unconditionally sets `student.examScore = grade`.
  - `ADD_LAB`: `PENDING_TARGET`, student selects lab `1..8`, capped at `spec.maxTotal()`. Never promotes `isAccepted` `false -> true`. Preserves `manual_score_override` if set.
  - `ADD_KT`: `PENDING_TARGET`, student selects KT `1..4` where `ktMaxProfile > 0`, capped at `ktMaxProfile.ktXMax()`, sets `ktXManualOverride = true`.
  - `SUB_LAB` / `SUB_KT`: if all slots are `0` post-stake, immediately `APPLIED` (`delta = 0`). Otherwise `PENDING_TARGET` with 10-minute `target_deadline_at`. Student must pick a slot with score `> 0`. Expired penalties are auto-applied (60s scheduler + lazy check) to the highest-scoring slot (tie-break lowest slot). Admins can also force-apply.
- **Audit, Leaderboard & Reset:** All actions logged to `AuditService`; `LeaderboardService.broadcastUpdate()` called after mutations. `AcademicResetService` deletes `lottery_spins` while keeping `lottery_config` and `lottery_rewards`.

## 5. API & Frontend
- **Admin API (`/api/admin/lottery`):** `GET`, `PUT`, `PATCH /toggle`, `GET /spins`, `POST /spins/{spinId}/force-apply`.
- **Student API (`/api/lottery`):** `GET /state`, `POST /spin`, `POST /spins/{spinId}/apply`.
- **Frontend:** `/admin/lottery` («Додеп / Лотерея») and `/participant/lottery` («Додеп») with custom SVG `LotteryWheel`, stake/balance controls, target selection modal, and spin history.
