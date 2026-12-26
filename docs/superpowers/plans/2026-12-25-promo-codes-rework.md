# Promo Codes Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework promo codes to support 7 balanced effect types (`ADD_CTF`, `SUB_CTF`, `ADD_LAB`, `SUB_LAB`, `ADD_KT`, `SUB_KT`, `EXAM_GRADE`), optional expiration dates, lottery-style score distribution for `+ЛР`/`+КТ`, random slot deduction for `-ЛР`/`-КТ`, lab history tracking (`PROMO_CODE`), and full claim history in admin and participant UIs.

**Architecture:** Extend `promo_codes` and `promo_code_claims` via Flyway `V70__rework_promo_codes.sql`, keep legacy types (`FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`) read-only/backward-compatible inside `StudentScoreCalculator`, and have `PromoCodeService` invoke existing public balance/mutation helpers on `LotteryService` (`applyLabMutation`, `applyKtMutation`, `computeCtfContext`, `buildBalances`). Extract frontend admin and participant promo views plus a reusable score distribution modal into `frontend/src/features/promo/`.

**Tech Stack:** Java 21, Spring Boot, JPA/Hibernate (JSONB via `@JdbcTypeCode(SqlTypes.JSON)`), Flyway + PostgreSQL, JUnit 5 + Mockito + AssertJ, React 18, TypeScript, Tailwind semantic tokens, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-25-promo-codes-rework-design.md`

## Global Constraints

- Flyway migration must be `V70__rework_promo_codes.sql` (after `V69__dodep_access.sql`).
- One student can claim a given promo code at most once (`UNIQUE (promo_code_id, student_id)`).
- Legacy promo types (`FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`) must remain readable and computed in `StudentScoreCalculator`, and must be rejected on `POST /api/admin/promo-codes`.
- New promo types (`ADD_CTF`, `SUB_CTF`, `ADD_LAB`, `SUB_LAB`, `ADD_KT`, `SUB_KT`, `EXAM_GRADE`) must NOT be double-counted in `StudentScoreCalculator`.
- All user-facing error/success copy and UI labels must be in Russian.
- Frontend styling must use project semantic tokens (4-theme compatible) and responsive layout.
- Work in isolated worktree `.worktrees/promo-codes-rework` on branch `feat/promo-codes-rework`; commit locally after each passing task; never `git push`.

## Review Focus

1. **All native slots already full on `ADD_LAB` / `ADD_KT` (or no KTs configured):** `applyTarget` immediately unlocks cross-category transfer (`LAB` ↔ `KT` → `CTF`) and `PromoScoreDistributionModal` renders cross-category options immediately on open (pinned in Task 2 & Task 6).
2. **`SUB_LAB` / `SUB_KT` greedy random deduction across multiple slots and zero-balance case:** when the first randomly chosen slot has fewer points than the penalty, deduction continues to subsequent shuffled non-zero slots until covered or all slots reach 0; when all slots are 0, claim succeeds with `appliedDelta = 0` and empty `allocations` (pinned in Task 2).
3. **Exact expiration boundary (`expiresAt.equals(now)`) and combined exhausted+expired status:** `!expiresAt.isAfter(now)` rejects redemption with `"Срок действия этого промокода истёк"`; status priority is `EXHAUSTED` → `EXPIRED` → `ACTIVE`; dashboard counts only `ACTIVE` (pinned in Task 1, Task 2 & Task 3).
4. **`EXAM_GRADE` non-downgrade:** redeeming grade `4` when student already has `5` leaves `student.examScore == 5`, stores `previousValue = 5, newValue = 5, appliedDelta = 0`, and informs the student their higher grade was kept (pinned in Task 2).
5. **Concurrent/duplicate or foreign `applyTarget`:** `applyTarget` locks claim via `findByIdForUpdate` (`PESSIMISTIC_WRITE`), rejects claims belonging to another student and already-`APPLIED` claims without mutating balances twice (pinned in Task 2).

---

### Task 1: Schema Migration V70, Domain Entities, `LabHistorySource.PROMO_CODE`, and `StudentScoreCalculator` / Dashboard Compatibility

**Files:**
- Create: `backend/src/main/resources/db/migration/V70__rework_promo_codes.sql`
- Create: `backend/src/main/java/com/arcx/ctfplatform/modifiers/entity/PromoCodeClaimStatus.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/modifiers/entity/PromoCodeStatus.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/entity/PromoModifierType.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/entity/PromoCode.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/entity/PromoCodeClaim.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/repository/PromoCodeClaimRepository.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/LabHistorySource.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentScoreCalculator.java:703-719,820-836`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/controller/AdminDashboardController.java:95-105`
- Modify: `backend/src/test/java/com/arcx/ctfplatform/leaderboard/service/LeaderboardServiceTest.java:724-735`
- Modify: `backend/src/test/java/com/arcx/ctfplatform/academic/service/AdminProgressServiceTest.java:112-126`
- Test: `backend/src/test/java/com/arcx/ctfplatform/modifiers/entity/PromoDomainCompatibilityTest.java`

**Interfaces:**
- Consumes: `LotteryAllocation` (`com.arcx.ctfplatform.lottery.entity.LotteryAllocation`), `TimeProvider` (`com.arcx.ctfplatform.common.time.TimeProvider`).
- Produces:
  - `PromoModifierType` values: `FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`, `ADD_CTF`, `SUB_CTF`, `ADD_LAB`, `SUB_LAB`, `ADD_KT`, `SUB_KT`, `EXAM_GRADE` with `boolean isLegacy()`, `boolean requiresTargetSelection()`, `boolean isPenalty()`.
  - `PromoCodeClaimStatus`: `APPLIED`, `PENDING_TARGET`.
  - `PromoCodeStatus`: `ACTIVE`, `EXPIRED`, `EXHAUSTED`.
  - `PromoCode`: `BigDecimal value` (`precision = 8, scale = 2`), `Instant expiresAt`, `PromoCodeStatus resolveStatus(Instant now)`.
  - `PromoCodeClaim`: `PromoCodeClaimStatus status`, `BigDecimal remainingValue`, `BigDecimal appliedDelta`, `BigDecimal previousValue`, `BigDecimal newValue`, `List<LotteryAllocation> allocations` (JSONB), `Instant appliedAt`.
  - `PromoCodeClaimRepository`: `findByIdForUpdate(UUID id)`, `findAllByPromoCodeIdOrderByClaimedAtDesc(UUID promoCodeId)`, `findAllByStudentIdWithPromoCodeOrderByClaimedAtDesc(UUID studentId)`, `findAllWithPromoCodeOrderByClaimedAtDesc()`.
  - `LabHistorySource.PROMO_CODE` (`isSystemSource() == true`).

- [ ] **Step 1: Write failing tests in `PromoDomainCompatibilityTest.java`**
  Assert:
  1. `PromoModifierType.isLegacy()`, `requiresTargetSelection()`, `isPenalty()` classifications for all 11 enum values.
  2. `PromoCode.resolveStatus(now)` priority: `usedCount >= maxUses` -> `EXHAUSTED` even if also expired; `expiresAt <= now` (including exact equality `expiresAt.equals(now)`) -> `EXPIRED`; otherwise `ACTIVE`.
  3. `StudentScoreCalculator.calculateCtfScore` and `calculateSummedCtfScore` apply legacy `FIXED_ADD`/`FIXED_SUB`/`DOUBLE_COEFF`/`TEMP_MULTIPLIER` using `BigDecimal` values and completely ignore new types (`ADD_CTF`, `SUB_CTF`, `ADD_LAB`, `SUB_LAB`, `ADD_KT`, `SUB_KT`, `EXAM_GRADE`).
  4. `LabHistorySource.PROMO_CODE.isSystemSource()` is `true`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.modifiers.entity.PromoDomainCompatibilityTest"`
  Expected: FAIL (missing enum values / types).

- [ ] **Step 3: Create `V70__rework_promo_codes.sql` and update domain entities, repository, `LabHistorySource`, `StudentScoreCalculator`, `AdminDashboardController`, and existing test builders**
  - Create `V70__rework_promo_codes.sql` per Spec §5.1 (alter `promo_codes.value` to `NUMERIC(8, 2)`, add `expires_at TIMESTAMPTZ`, add `status`, `remaining_value`, `applied_delta`, `previous_value`, `new_value`, `allocations`, `applied_at` to `promo_code_claims`, backfill `applied_at = claimed_at`, create the 2 descending indexes).
  - Create `PromoCodeClaimStatus` and `PromoCodeStatus`.
  - Update `PromoModifierType`, `PromoCode` (`value` -> `BigDecimal`, `expiresAt`, `resolveStatus(Instant now)`), `PromoCodeClaim` (new columns + `@JdbcTypeCode(SqlTypes.JSON)` `allocations` default empty `ArrayList`).
  - Add repository methods in `PromoCodeClaimRepository` (`@Lock(LockModeType.PESSIMISTIC_WRITE)` `findByIdForUpdate`, plus `JOIN FETCH c.promoCode` ordered queries).
  - Add `PROMO_CODE` to `LabHistorySource` (`isSystemSource() == true`).
  - Update `StudentScoreCalculator` lines 703–719 and 820–836: convert `BigDecimal` via `intValue()`, add `default -> {}` so new types are skipped.
  - Update `AdminDashboardController`: filter `activePromoCodesCount` using `p.resolveStatus(Instant.now()) == PromoCodeStatus.ACTIVE`.
  - Update `BigDecimal.valueOf(...)` calls in `LeaderboardServiceTest.java`, `AdminProgressServiceTest.java`, and compile-fix `PromoCodeController.java` / `AdminPromoCodeController.java` / `PromoCodeServiceTest.java` if needed for `BigDecimal` value.

- [ ] **Step 4: Run targeted backend tests**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.modifiers.*" --tests "com.arcx.ctfplatform.leaderboard.service.LeaderboardServiceTest" --tests "com.arcx.ctfplatform.academic.service.AdminProgressServiceTest" --tests "com.arcx.ctfplatform.academic.controller.AdminDashboardControllerTest"`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add backend/src/main/resources/db/migration/V70__rework_promo_codes.sql \
    backend/src/main/java/com/arcx/ctfplatform/modifiers/ \
    backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/LabHistorySource.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentScoreCalculator.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/controller/AdminDashboardController.java \
    backend/src/test/java/com/arcx/ctfplatform/
  git commit -m "feat(promo): add V70 migration, domain types, and backward-compatible score calculation"
  ```

---

### Task 2: Backend Promo DTOs and `PromoCodeService` Core Business Logic

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/PromoCodeClaimDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/StudentPromoStateDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/ApplyPromoTargetRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/ApplyPromoTargetResponse.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/PromoCodeCreateRequest.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/PromoCodeResponse.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/RedeemPromoCodeResponse.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/service/PromoCodeService.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/modifiers/service/PromoCodeServiceTest.java`

**Interfaces:**
- Consumes: Task 1 entities/repos, `LotteryService` (`computeCtfContext`, `buildBalances`, `applyLabMutation`, `applyKtMutation`), `ScoreAdjustmentRepository`, `StudentLabRepository`, `LeaderboardService`, `TimeProvider`.
- Produces:
  - `PromoCodeClaimDto(UUID id, UUID promoCodeId, String code, PromoModifierType modifierType, BigDecimal value, UUID studentId, String studentName, String groupName, Instant claimedAt, Instant appliedAt, PromoCodeClaimStatus status, BigDecimal remainingValue, BigDecimal appliedDelta, BigDecimal previousValue, BigDecimal newValue, List<LotteryAllocation> allocations)`
  - `StudentPromoStateDto(StudentLotteryBalancesDto balances, List<PromoCodeClaimDto> pendingClaims, List<PromoCodeClaimDto> history)`
  - `ApplyPromoTargetRequest(Integer targetSlot, LotteryStakeSource targetSource)`
  - `ApplyPromoTargetResponse(PromoCodeClaimDto claim, StudentLotteryBalancesDto balances)`
  - `PromoCodeCreateRequest(@NotBlank String code, @NotNull PromoModifierType modifierType, @NotNull BigDecimal value, Integer maxUses, Instant expiresAt)`
  - `PromoCodeResponse(UUID id, String code, PromoModifierType modifierType, BigDecimal value, boolean isUsed, UUID usedByStudentId, String usedByStudentName, Instant usedAt, Integer maxUses, Integer usedCount, Instant expiresAt, PromoCodeStatus status, List<PromoCodeClaimDto> recentClaims)`
  - `RedeemPromoCodeResponse(boolean accepted, String message, int bonusPoints, int bonusAttempts, PromoCodeClaimDto claim, StudentLotteryBalancesDto balances)`
  - `PromoCodeService` methods:
    - `RedeemPromoCodeResponse redeemCode(UUID userId, String code)`
    - `PromoCode claimCode(UUID userId, String code)` (delegates or kept compatible for `/claim`)
    - `ApplyPromoTargetResponse applyTarget(UUID userId, UUID claimId, ApplyPromoTargetRequest request)`
    - `StudentPromoStateDto getStudentState(UUID userId)`
    - `void setRandom(Random random)` (for deterministic tests of `SUB_LAB`/`SUB_KT`)

- [ ] **Step 1: Write failing unit tests in `PromoCodeServiceTest.java`**
  Cover:
  1. Validation errors: blank/unknown code, blocked/unverified student, already used by student, expired (`expiresAt.equals(now)` and `expiresAt.isBefore(now)` -> `"Срок действия этого промокода истёк"`), exhausted (`usedCount >= maxUses`).
  2. `ADD_CTF` and `SUB_CTF` (including clamping `SUB_CTF` at 0 when CTF balance is smaller than penalty).
  3. `EXAM_GRADE`: sets grade when null, upgrades `3 -> 5`, does NOT downgrade `5 -> 4` (persists `previousValue=5, newValue=5, appliedDelta=0` and returns Russian message stating higher grade was kept).
  4. `ADD_LAB` and `ADD_KT`: creates `PENDING_TARGET` claim with `remainingValue = value` and returns `balances`.
  5. `applyTarget` for `ADD_LAB`:
     - Partial fill of lab 1 (`max=10, cur=8`, promo `+5`) leaves `remainingValue=3`, `status=PENDING_TARGET`, records `LotteryAllocation`, calls `applyLabMutation(..., LabHistorySource.PROMO_CODE, ...)`.
     - Rejects cross-category transfer while any lab still has room.
     - Allows cross-category transfer to `KT` or `CTF` when all 8 labs are already at max (Review Focus #1).
     - Rejects foreign `claimId` (another student) and already-`APPLIED` claim (Review Focus #5).
  6. `applyTarget` for `ADD_KT`: normal KT allocation + cross-category transfer when no KTs configured or all configured KTs are full.
  7. `SUB_LAB` and `SUB_KT` random deduction (with seeded `Random`):
     - Deducts greedily across multiple shuffled non-zero slots when first chosen slot has fewer points than penalty (Review Focus #2).
     - Succeeds cleanly with `appliedDelta=0`, empty `allocations` when all slots have 0 points (Review Focus #2).
  8. Legacy promo code redemption still creates `APPLIED` claim without creating `ScoreAdjustment`.
  9. `getStudentState(userId)` returns `balances`, `pendingClaims` (ASC), and `history` (DESC).

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.modifiers.service.PromoCodeServiceTest"`
  Expected: FAIL.

- [ ] **Step 3: Implement DTOs and `PromoCodeService`**
  - Create the 4 new DTOs and update the 3 existing DTOs per Interfaces block.
  - Implement `PromoCodeService` per Spec §5.5 using `LotteryService` public helpers, `ScoreAdjustmentRepository`, `StudentLabRepository`, `TimeProvider`, and injectable `Random` (default `new SecureRandom()`).
  - Ensure `applyTarget` uses `studentRepository.findByUserIdWithLock(userId)` and `promoCodeClaimRepository.findByIdForUpdate(claimId)`.
  - Derive native capacity checks (`hasAvailableLabCapacity`, `hasAvailableKtCapacity`) directly from `StudentLotteryBalancesDto` returned by `lotteryService.buildBalances(student, ctx)` so `LotteryService` needs zero changes.

- [ ] **Step 4: Run test to verify it passes**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.modifiers.service.PromoCodeServiceTest"`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add backend/src/main/java/com/arcx/ctfplatform/modifiers/dto/ \
    backend/src/main/java/com/arcx/ctfplatform/modifiers/service/PromoCodeService.java \
    backend/src/test/java/com/arcx/ctfplatform/modifiers/service/PromoCodeServiceTest.java
  git commit -m "feat(promo): implement promo code effects, random deductions, and target distribution"
  ```

---

### Task 3: Backend Controllers (`AdminPromoCodeController` & `PromoCodeController`)

**Files:**
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/controller/AdminPromoCodeController.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/modifiers/controller/PromoCodeController.java`
- Create: `backend/src/test/java/com/arcx/ctfplatform/modifiers/controller/AdminPromoCodeControllerTest.java`

**Interfaces:**
- Consumes: Task 1 & Task 2 entities, DTOs, `PromoCodeService`, `PromoCodeRepository`, `PromoCodeClaimRepository`, `StudentRepository`, `AcademicGroupRepository`, `UserRepository`, `TimeProvider`.
- Produces REST endpoints:
  - `GET /api/admin/promo-codes` -> `List<PromoCodeResponse>` (with `expiresAt`, `status`, `recentClaims` capped at 3 newest claims with student fullName/username fallback and groupName).
  - `GET /api/admin/promo-codes/{id}/claims` -> `List<PromoCodeClaimDto>` (all claims ordered `claimedAt DESC`, `404` if promo not found).
  - `POST /api/admin/promo-codes` -> validates new-only `modifierType`, per-type `value` bounds (Spec §5.3), `maxUses >= 1`, `expiresAt > now` if provided.
  - `DELETE /api/admin/promo-codes/{id}` -> `204` or `404`.
  - `GET /api/promo-codes/my-state` -> `StudentPromoStateDto`.
  - `POST /api/promo-codes/redeem` -> `RedeemPromoCodeResponse`.
  - `POST /api/promo-codes/claims/{claimId}/apply-target` -> `ApplyPromoTargetResponse`.
  - `POST /api/promo-codes/claim` -> `PromoCode` (backward-compatible wrapper).

- [ ] **Step 1: Write failing tests in `AdminPromoCodeControllerTest.java`**
  Assert:
  1. `POST /api/admin/promo-codes` rejects legacy types (`FIXED_ADD`, `DOUBLE_COEFF`, etc.), rejects `EXAM_GRADE` outside `2..5` or fractional (`3.5`), rejects `ADD_CTF` fractional or `<1`, rejects `ADD_LAB > 143` or `<= 0`, rejects `ADD_KT > 100`, rejects `expiresAt <= now`, and accepts valid decimal `ADD_LAB` (`1.5`) + future `expiresAt`.
  2. `GET /api/admin/promo-codes` returns computed `status` (`ACTIVE`/`EXPIRED`/`EXHAUSTED`), caps `recentClaims` at 3 most recent claims sorted `claimedAt DESC`, and resolves `studentName` (fullName fallback username) and `groupName`.
  3. `GET /api/admin/promo-codes/{id}/claims` returns all claims (e.g. 5 claims) in `claimedAt DESC` order and returns `404` for unknown promo id.
  4. `PromoCodeController` delegates `/my-state`, `/redeem`, `/claims/{claimId}/apply-target` cleanly.

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.modifiers.controller.AdminPromoCodeControllerTest"`
  Expected: FAIL.

- [ ] **Step 3: Implement `AdminPromoCodeController` and `PromoCodeController`**
  - Update `AdminPromoCodeController` with `AcademicGroupRepository` and `TimeProvider`, per-type creation validation (Spec §5.3), `recentClaims` (max 3), and `GET /{id}/claims`.
  - Update `PromoCodeController` to expose `/my-state`, `/redeem`, `/claims/{claimId}/apply-target`, and `/claim`.
  - Check `PromoCodeServiceTest.java` if it instantiates `AdminPromoCodeController` directly and update constructor arguments cleanly.

- [ ] **Step 4: Run full backend test suite**
  Run: `cd backend && ./gradlew test`
  Expected: ALL backend tests PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add backend/src/main/java/com/arcx/ctfplatform/modifiers/controller/ \
    backend/src/test/java/com/arcx/ctfplatform/modifiers/
  git commit -m "feat(promo): add admin history/validation endpoints and student state/apply endpoints"
  ```

---

### Task 4: Frontend API Service, Types, Promo Format Helpers, and `LabHistorySource.PROMO_CODE`

**Files:**
- Modify: `frontend/src/shared/api/services/promoCodes.ts`
- Modify: `frontend/src/features/labs/labSourceMeta.ts`
- Create: `frontend/src/features/promo/lib/promoFormat.ts`
- Test: `frontend/src/features/promo/lib/promoFormat.test.ts`

**Interfaces:**
- Consumes: `StudentLotteryBalances`, `LotteryAllocation`, `LotteryStakeSource`, `formatAllocationTarget` from `@/shared/types/lottery`.
- Produces:
  - `promoCodes.ts`:
    - `PromoEffectType` (all 7 new + 4 legacy), `CreatablePromoEffectType` (7 new), `PromoCodeStatus` (`"ACTIVE" | "EXPIRED" | "EXHAUSTED"`), `PromoCodeClaimStatus` (`"APPLIED" | "PENDING_TARGET"`).
    - `PromoCodeClaim`, `PromoCode`, `PromoCodePayload`, `StudentPromoState`, `RedeemPromoCodeResponse`, `ApplyPromoTargetResponse`.
    - `promoCodesApi`: `getMyState()`, `redeem(code)`, `applyTarget(claimId, targetSlot, targetSource?)`.
    - `adminPromoCodesApi`: `getAll()`, `getClaims(id)`, `create(payload)`, `delete(id)`.
  - `promoFormat.ts`:
    - `CREATABLE_PROMO_TYPE_OPTIONS`, `PROMO_STATUS_META`, `formatPromoEffect(type, value)`, `formatPromoTypeLabel(type)`, `formatClaimOutcome(claim)`, `isLegacyPromoType(type)`, `formatPromoNumber(val)`.
  - `labSourceMeta.ts`: `PROMO_CODE: { label: "Промокод", tone: "info" }`.

- [ ] **Step 1: Write failing tests in `frontend/src/features/promo/lib/promoFormat.test.ts`**
  Assert:
  1. `formatPromoEffect` formats `+3 ЛР`, `-1.5 КТ`, `+50 CTF`, `Экзамен: 5`, and marks legacy types (`FIXED_ADD`, `DOUBLE_COEFF`).
  2. `formatClaimOutcome` renders multi-slot allocations (`ЛР 2: +2, ЛР 3: +1`), exam grade upgrade (`Экзамен: 3 → 5`) and preserved grade (`Экзамен: 5 (без изменений)`), zero deduction (`Списано 0 б.`), and pending state (`Осталось распределить: 2.5 б.`).
  3. `getLabSourceMeta("PROMO_CODE")` returns `{ label: "Промокод", tone: "info" }`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd frontend && npm test -- src/features/promo/lib/promoFormat.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `promoCodes.ts`, `labSourceMeta.ts`, and `promoFormat.ts`**
  - Update `frontend/src/shared/api/services/promoCodes.ts` matching exact backend DTO fields from Task 2/3.
  - Add `PROMO_CODE` entry to `LAB_SOURCE_META` in `frontend/src/features/labs/labSourceMeta.ts`.
  - Create `frontend/src/features/promo/lib/promoFormat.ts`.

- [ ] **Step 4: Run test to verify it passes**
  Run: `cd frontend && npm test -- src/features/promo/lib/promoFormat.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add frontend/src/shared/api/services/promoCodes.ts \
    frontend/src/features/labs/labSourceMeta.ts \
    frontend/src/features/promo/lib/
  git commit -m "feat(promo): update frontend promo API types, formatters, and lab history source"
  ```

---

### Task 5: Frontend Admin Promo Codes UI (`AdminPromoCodesView` + `AdminPromoHistoryModal`)

**Files:**
- Create: `frontend/src/features/promo/ui/AdminPromoHistoryModal.tsx`
- Create: `frontend/src/features/promo/ui/AdminPromoCodesView.tsx`
- Modify: `frontend/src/pages/AdminPages.tsx:12-14,2210-2475,3250`
- Test: `frontend/src/features/promo/ui/AdminPromoCodesView.test.tsx`

**Interfaces:**
- Consumes: `adminPromoCodesApi`, `PromoCode`, `PromoCodeClaim`, `CreatablePromoEffectType` from Task 4.
- Produces: `AdminPromoCodesView` rendered by `AdminPromoCodesPage` in `AdminPages.tsx`.

- [ ] **Step 1: Write failing tests in `AdminPromoCodesView.test.tsx`**
  Assert:
  1. Renders status badges (`Активен`, `Истёк`, `Исчерпан`), expiration column (`Без срока` vs formatted date), and status filter narrows rows.
  2. When `usedCount <= 3`, renders student names + timestamps inline; when `usedCount > 3`, renders 3 recent items plus clickable `"Все применения (5)"` button that calls `adminPromoCodesApi.getClaims(id)` and opens `AdminPromoHistoryModal` displaying all 5 rows with student name, group, timestamp, status, and outcome breakdown.
  3. Create modal offers only the 7 new types (no legacy `DOUBLE_COEFF` / `TEMP_MULTIPLIER`), switches value input to 2–5 selector for `EXAM_GRADE`, converts optional `expiresAt` (`datetime-local`) to ISO string on submit, and omits `expiresAt` when empty.
  4. Delete confirmation warns that applied points/grades are not rolled back when `usedCount > 0`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd frontend && npm test -- src/features/promo/ui/AdminPromoCodesView.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement `AdminPromoHistoryModal.tsx`, `AdminPromoCodesView.tsx`, and wire into `AdminPages.tsx`**
  - Follow Spec §5.7 for columns, filters, creation modal, and full history modal.
  - Replace `AdminPromoCodesManagerPage` in `AdminPages.tsx` with `export const AdminPromoCodesPage = () => <AdminPromoCodesView />;` (and clean up now-unused imports in `AdminPages.tsx` so `tsc -b` stays clean).

- [ ] **Step 4: Run test to verify it passes**
  Run: `cd frontend && npm test -- src/features/promo/ui/AdminPromoCodesView.test.tsx`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add frontend/src/features/promo/ui/AdminPromoCodesView.tsx \
    frontend/src/features/promo/ui/AdminPromoHistoryModal.tsx \
    frontend/src/features/promo/ui/AdminPromoCodesView.test.tsx \
    frontend/src/pages/AdminPages.tsx
  git commit -m "feat(promo): redesign admin promo codes page with expiration and claim history modal"
  ```

---

### Task 6: Frontend Participant Promo Codes UI (`ParticipantPromoCodesView` + `PromoScoreDistributionModal`)

**Files:**
- Create: `frontend/src/features/promo/ui/PromoScoreDistributionModal.tsx`
- Create: `frontend/src/features/promo/ui/ParticipantPromoCodesView.tsx`
- Modify: `frontend/src/pages/ParticipantPages.tsx:28-31,1244-1325`
- Test: `frontend/src/features/promo/ui/ParticipantPromoCodesView.test.tsx`

**Interfaces:**
- Consumes: `promoCodesApi`, `PromoCodeClaim`, `StudentPromoState` from Task 4; `StudentLotteryBalances`, `LotteryStakeSource` from `@/shared/types/lottery`.
- Produces: `ParticipantPromoCodesView` rendered by `PromoCodePage` in `ParticipantPages.tsx`.

- [ ] **Step 1: Write failing tests in `ParticipantPromoCodesView.test.tsx`**
  Assert:
  1. Loads `promoCodesApi.getMyState()` on mount; renders personal promo history with code, effect, timestamp, status, and outcome breakdown.
  2. Redeeming `ADD_LAB` opens `PromoScoreDistributionModal` immediately showing remaining points, lab slots (`Станет: X / Y`), and calls `promoCodesApi.applyTarget(claimId, slot, "LAB")` on click; when response stays `PENDING_TARGET`, keeps modal open with updated remaining value and allocation badges; when response becomes `APPLIED`, closes modal and updates history.
  3. When all labs are already at max on an `ADD_LAB` pending claim, `PromoScoreDistributionModal` immediately unlocks cross-category transfer (`KT` and `CTF`) and calls `applyTarget(claimId, null, "CTF")` on CTF button click (Review Focus #1).
  4. When student reloads with existing `pendingClaims`, displays reminder card with `"Распределить баллы"` button that reopens the distribution modal.
  5. Redeeming `EXAM_GRADE` / `SUB_LAB` shows toast message, does NOT open distribution modal, and refreshes history immediately.

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd frontend && npm test -- src/features/promo/ui/ParticipantPromoCodesView.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement `PromoScoreDistributionModal.tsx`, `ParticipantPromoCodesView.tsx`, and wire into `ParticipantPages.tsx`**
  - Match the visual layout and UX of `ParticipantLotteryPage.tsx` target modal (allocated badges, native slots grid with next-value & leftover preview, cross-category transfer to KT/LAB and CTF when native category is full).
  - Replace `PromoCodePage` body in `ParticipantPages.tsx` with `<ParticipantPromoCodesView />` and remove unused imports.

- [ ] **Step 4: Run full frontend tests & production typecheck/build**
  Run: `cd frontend && npm test && npm run build`
  Expected: ALL frontend tests PASS and `tsc -b && vite build` succeeds cleanly.

- [ ] **Step 5: Commit**
  ```bash
  git add frontend/src/features/promo/ui/PromoScoreDistributionModal.tsx \
    frontend/src/features/promo/ui/ParticipantPromoCodesView.tsx \
    frontend/src/features/promo/ui/ParticipantPromoCodesView.test.tsx \
    frontend/src/pages/ParticipantPages.tsx
  git commit -m "feat(promo): add participant promo history and score distribution modal"
  ```
