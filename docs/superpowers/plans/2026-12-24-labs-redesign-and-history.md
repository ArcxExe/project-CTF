# Labs Redesign & Per-Lab History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Переработать раздел «Лабораторные» у студента (личный список ЛР 1–8 со статусами зачёта и историей баллов без дубля ведомости) и у админа (перенести третьей вкладкой «Лабораторные и зачёты» в «Ведомость / Рейтинг» с просмотром истории происхождения баллов и подтверждением/снятием зачёта), добавив единый журнал `student_lab_history` и отказоустойчивый бэкфил прошлых игровых событий.

**Architecture:** На бэкенде добавляется таблица `student_lab_history` (Flyway `V68`) с изолированными PL/pgSQL `EXCEPTION WHEN OTHERS` блоками бэкфила 7 игровых таблиц, запись всех 7+ точек мутации `StudentLab` в единый журнал и сервис `StudentLabManagementService` с новыми REST-эндпоинтами `/api/labs/me` и `/api/admin/labs/**`. На фронтенде создаётся модуль `frontend/src/features/labs/` (общая панель истории, `ParticipantLabsView`, `AdminLabsCreditsTab`), убирается пункт `/admin/labs` из бокового меню админа с редиректом на `/admin/rating?tab=labs`, а `AdminRatingPage` получает 3-ю вкладку.

**Tech Stack:** Java 21, Spring Boot 3.5, Spring Data JPA, Flyway (PostgreSQL), JUnit 5 + Mockito; React 18, TypeScript, Tailwind CSS (семантические токены 4 тем), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-24-labs-redesign-and-history-design.md`

## Global Constraints

- PostgreSQL + Flyway миграция строго `V68__create_student_lab_history.sql` (после `V67__drop_icon_crops.sql`); каждый блок бэкфила изолирован в `DO $$ BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING 'student_lab_history backfill skipped for <source>: %', SQLERRM; END $$;`.
- Нормативы ЛР 1–8 не меняются: `10, 12, 12, 15, 24, 28, 20, 22` (макс. `143`), формула `S%` и правила игр «Додепа» не меняются.
- Старые эндпоинты `/api/lab-scores` и `/api/admin/lab-scores` сохраняются без ломающих изменений.
- Существующие сигнатуры конструкторов `LabScoreService` (4 аргумента), `GradebookService` (12 аргументов) и `AcademicResetService` (16 аргументов) сохраняются без изменений; новые зависимости подключаются через `@Autowired(required = false)` + сеттеры.
- Алфавитная сортировка ФИО строго по русской локали (`Collator.getInstance(Locale.forLanguageTag("ru-RU"))` с `Collator.SECONDARY` на бэкенде, `compareStudentNames` на фронтенде).
- Темизация фронтенда строго на семантических CSS-переменных проекта (поддержка всех 4 тем), адаптивная вёрстка для мобильных и десктопа.
- После каждого завершённого таска с зелёными тестами — локальный `git commit` в стиле Conventional Commits без `git push`.

## Review Focus

1. Нестандартные/битые JSONB или сиротские строки в 7 игровых таблицах во время Flyway `V68` → миграция обязана не падать (savepoint `EXCEPTION WHEN OTHERS`, `to_regclass`, `INNER JOIN students`, `jsonb_typeof`, regex-проверки), а дельта основного слота для `DistributableRound` (`blackjack_rounds`, `roulette_spins`, `slot_rounds`, `crash_rounds`) вычитает сумму `transfers` → проверяется в **Task 1**.
2. Подтверждение/снятие зачёта студенту с ранее выставленным `LabScore.manualEligibilityOverride = true` или `LabScore.manualScoreOverride = true` → оба эндпоинта (`PUT .../credit` и `POST .../accept-all-scored`) обязаны сбросить `manualEligibilityOverride = false`, пересчитать `isEligible` по `8/8` и сохранить `manualScoreOverride` и существующие баллы ЛР → проверяется в **Task 4**.
3. Двойная запись в `student_lab_history` на одну операцию (`GradebookService.updateLabDetail` → `LabScoreService.recordLab`, `PokerExchange` с `recoverable`) или мусорные записи при неизменных баллах и зачёте → ровно 1 запись на реальное изменение и 0 записей при no-op → проверяется в **Task 2** и **Task 3**.
4. Непривязанный / `PENDING_BINDING_VERIFICATION` / `BLOCKED` студент вызывает `GET /api/labs/me`, либо утечка внутренних логинов/ID админов в истории студента → `GET /api/labs/me` возвращает `404` для непривязанных/заблокированных, скрывает `actorUserId`, заменяет имена преподавателей/админов на `"Преподаватель"` (игр — на `"Система"`), а UI студента корректно показывает пустое состояние → проверяется в **Task 4** и **Task 5**.
5. Рендер `AdminRatingPage` вне `<MemoryRouter>` в существующих тестах и переход по старой ссылке `/admin/labs` → безопасное чтение `?tab=labs` без падения вне роутера, редирект `/admin/labs` → `/admin/rating?tab=labs`, и обновление `AppLayout.test.tsx` (16 ссылок админа вместо 17) → проверяется в **Task 6**.

## File Structure

**Backend (Create):**
- `backend/src/main/resources/db/migration/V68__create_student_lab_history.sql`
- `backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/LabHistorySource.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/StudentLabHistory.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/repository/lab/StudentLabHistoryRepository.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/LabHistoryEntryDto.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/LabDetailItemDto.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/StudentLabsOverviewDto.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/AdminStudentLabSummaryDto.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/LabCreditUpdateRequest.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/AcceptAllScoredLabsRequest.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/service/lab/StudentLabManagementService.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/controller/lab/StudentLabsController.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/controller/lab/AdminLabsController.java`
- `backend/src/test/java/com/arcx/ctfplatform/students/migration/V68MigrationSafetyTest.java`
- `backend/src/test/java/com/arcx/ctfplatform/lottery/service/LabHistoryGamesTest.java`
- `backend/src/test/java/com/arcx/ctfplatform/students/service/lab/StudentLabManagementServiceTest.java`
- `backend/src/test/java/com/arcx/ctfplatform/students/controller/lab/LabsControllersTest.java`

**Backend (Modify):**
- `backend/src/main/java/com/arcx/ctfplatform/academic/repository/StudentRepository.java`
- `backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentService.java`
- `backend/src/main/java/com/arcx/ctfplatform/academic/service/AcademicResetService.java`
- `backend/src/main/java/com/arcx/ctfplatform/students/service/lab/LabScoreService.java`
- `backend/src/main/java/com/arcx/ctfplatform/academic/gradebook/GradebookService.java`
- `backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentImportService.java`
- `backend/src/main/java/com/arcx/ctfplatform/lottery/service/LotteryService.java`
- `backend/src/main/java/com/arcx/ctfplatform/lottery/service/RoundScores.java`
- `backend/src/main/java/com/arcx/ctfplatform/lottery/service/DropService.java`
- `backend/src/main/java/com/arcx/ctfplatform/poker/PokerExchange.java`
- `backend/src/test/java/com/arcx/ctfplatform/academic/service/AcademicResetServiceTest.java`
- `backend/src/test/java/com/arcx/ctfplatform/students/service/lab/LabScoreServiceTest.java`
- `backend/src/test/java/com/arcx/ctfplatform/academic/gradebook/GradebookServiceTest.java`

**Frontend (Create):**
- `frontend/src/shared/api/services/labs.ts`
- `frontend/src/features/labs/labSourceMeta.ts`
- `frontend/src/features/labs/LabHistoryPanel.tsx`
- `frontend/src/features/labs/ParticipantLabsView.tsx`
- `frontend/src/features/labs/AdminLabsCreditsTab.tsx`
- `frontend/src/features/labs/ParticipantLabsView.test.tsx`
- `frontend/src/features/labs/AdminLabsCreditsTab.test.tsx`

**Frontend (Modify):**
- `frontend/src/pages/ParticipantPages.tsx`
- `frontend/src/pages/AdminPages.tsx`
- `frontend/src/widgets/AppLayout/AppLayout.tsx`
- `frontend/src/app/router.tsx`
- `frontend/src/widgets/AppLayout/AppLayout.test.tsx`
- `frontend/src/pages/AdminRatingPage.test.tsx`
- `frontend/src/pages/LabsSorting.test.tsx`

---

### Task 1: Flyway Migration `V68__create_student_lab_history.sql`, Entity, Repository & Cleanup Hooks

**Files:**
- Create: `backend/src/main/resources/db/migration/V68__create_student_lab_history.sql`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/LabHistorySource.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/StudentLabHistory.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/repository/lab/StudentLabHistoryRepository.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/repository/StudentRepository.java:80-95`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentService.java:460-472`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/service/AcademicResetService.java:286-320`
- Test: `backend/src/test/java/com/arcx/ctfplatform/students/migration/V68MigrationSafetyTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/academic/service/AcademicResetServiceTest.java`

**Interfaces:**
- Produces:
  - Enum `com.arcx.ctfplatform.students.entity.lab.LabHistorySource`: `GRADEBOOK`, `DEFENSE`, `IMPORT`, `ADMIN_CREDIT`, `ADMIN_REVOKE`, `LOTTERY`, `BLACKJACK`, `ROULETTE`, `SLOTS`, `CRASH`, `DROP`, `POKER` (plus helper `public boolean isSystemSource()` returning `true` for the 7 game sources).
  - Entity `StudentLabHistory` mapped to `student_lab_history` with fields: `id (UUID)`, `student (Student)`, `labNumber (int)`, `source (LabHistorySource)`, `oldScore (BigDecimal)`, `newScore (BigDecimal)`, `delta (BigDecimal)`, `oldAccepted (Boolean)`, `newAccepted (Boolean)`, `reason (String)`, `actorUserId (UUID)`, `actorName (String)`, `createdAt (Instant)`.
  - `StudentLabHistoryRepository extends JpaRepository<StudentLabHistory, UUID>`:
    - `List<StudentLabHistory> findAllByStudentIdOrderByCreatedAtDesc(UUID studentId);`
    - `List<StudentLabHistory> findAllByStudentIdAndLabNumberOrderByCreatedAtDesc(UUID studentId, int labNumber);`
    - `@Modifying @Query("DELETE FROM StudentLabHistory h") int deleteAllHistory();`
    - `@Modifying @Query("DELETE FROM StudentLabHistory h WHERE h.student.id IN :studentIds") int deleteByStudentIdIn(@Param("studentIds") Collection<UUID> studentIds);`
  - `AcademicResetService.setStudentLabHistoryRepository(StudentLabHistoryRepository repo)` (keep existing 16-arg constructor untouched).
  - `StudentRepository.deleteStudentLabHistoryByStudentId(@Param("studentId") UUID studentId)` native query.

- [ ] **Step 1: Write failing tests in `V68MigrationSafetyTest.java` and `AcademicResetServiceTest.java`**
  - `V68MigrationSafetyTest`: reads `src/main/resources/db/migration/V68__create_student_lab_history.sql` and asserts:
    - Contains `CREATE TABLE IF NOT EXISTS student_lab_history` and both indexes (`idx_student_lab_history_student_lab`, `idx_student_lab_history_student_created`).
    - Contains 7 separate `EXCEPTION WHEN OTHERS` blocks (`lottery_spins`, `blackjack_rounds`, `roulette_spins`, `slot_rounds`, `crash_rounds`, `ctf_drop_openings`, `poker_ledger`), each guarded by `to_regclass('public.<table>') IS NOT NULL`, `INNER JOIN students`, and `jsonb_typeof` before `jsonb_array_elements`.
    - `roulette_spins` uses `total_delta`, and all 4 distributable round tables subtract `transfers` sum when computing the main slot delta.
    - Contains regex validation before numeric/slot casts (`^[1-8]$`, `^-?[0-9]+(\.[0-9]+)?$`).
  - `AcademicResetServiceTest`: add two tests verifying `studentLabHistoryRepository.deleteAllHistory()` is called on full reset and `deleteByStudentIdIn(batch)` is called on scoped reset.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.migration.V68MigrationSafetyTest" --tests "com.arcx.ctfplatform.academic.service.AcademicResetServiceTest"`
  Expected: FAIL (missing `V68__create_student_lab_history.sql` and `StudentLabHistoryRepository`).

- [ ] **Step 3: Create `V68__create_student_lab_history.sql`, `LabHistorySource`, `StudentLabHistory`, `StudentLabHistoryRepository`**
  - Follow exact column definitions and constraints from Spec §5.1.
  - Wrap each of the 7 backfill blocks in its own `DO $$ BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING 'student_lab_history backfill skipped for <source>: %', SQLERRM; END $$;` block.
  - Backfill rules verbatim from Spec §5.1:
    - `lottery_spins` (`LOTTERY`): (1) `stake_source = 'LAB'` stake deduction (`-stake_amount`); (2) `allocations` elements where `source = 'LAB'` or (`source IS NULL` and `reward_type IN ('ADD_LAB','SUB_LAB')`); (3) fallback for empty `allocations` with `status = 'APPLIED'`, `reward_type IN ('ADD_LAB','SUB_LAB')`, `target_slot BETWEEN 1 AND 8`, `COALESCE(applied_delta,0) <> 0`.
    - `blackjack_rounds` (`BLACKJACK`), `roulette_spins` (`ROULETTE`, column `total_delta`), `slot_rounds` (`SLOTS`), `crash_rounds` (`CRASH`): main slot delta = `round_delta - COALESCE(sum(transfers.delta), 0)` when `stake_source = 'LAB'` and (`finished_at IS NOT NULL` where applicable) and `<> 0`; plus each `transfers` element with `source = 'LAB'` as its own row (`previousValue`, `newValue`, `delta`).
    - `ctf_drop_openings` (`DROP`): (1) case payment when `source = 'LAB'` from `charges` (`-amount`) or fallback `source_slot` / `-price` when `charges` is empty; (2) `allocations` (`{slot, delta}`) for `prize IN ('ADD_LAB','SUB_LAB')`; (3) `prize = 'LAB_MAX' AND NOT pending AND target BETWEEN 1 AND 8` (`new_accepted = TRUE`); (4) `prize = 'LAB_ONE' AND NOT pending AND target BETWEEN 1 AND 8` (`new_accepted = FALSE`). Do not guess `LAB_ALL`/`BOTH_ALL`.
    - `poker_ledger` (`POKER`): `event IN ('DEPOSIT','RETURN','PROFIT')` where `detail->>'title' ~ '^ЛР [1-8]$'` and `detail->>'points'` is a positive number (`-points` for `DEPOSIT`, `+points` for `RETURN`/`PROFIT`).
  - Set `actor_name = 'Система'` for all backfilled game rows and `created_at` from each event's timestamp (`COALESCE(applied_at, created_at)` / `COALESCE(finished_at, created_at)` / `created_at` / `opened_at`).

- [ ] **Step 4: Add cleanup hooks in `StudentRepository`, `StudentService`, and `AcademicResetService`**
  - Add native delete method in `StudentRepository` matching `deleteLabScoreHistoryByStudentId` style.
  - Call `studentRepository.deleteStudentLabHistoryByStudentId(studentId)` in `StudentService.deleteStudent` right before `deleteLabScoreHistoryByStudentId`.
  - Add `@Autowired(required = false) private StudentLabHistoryRepository studentLabHistoryRepository;` + setter in `AcademicResetService` and delete history in both full and scoped reset branches (do not change the 16-arg constructor).

- [ ] **Step 5: Run tests to verify pass**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.migration.V68MigrationSafetyTest" --tests "com.arcx.ctfplatform.academic.service.AcademicResetServiceTest"`
  Expected: PASS

- [ ] **Step 6: Commit**
  ```bash
  git add backend/src/main/resources/db/migration/V68__create_student_lab_history.sql \
    backend/src/main/java/com/arcx/ctfplatform/students/entity/lab/ \
    backend/src/main/java/com/arcx/ctfplatform/students/repository/lab/StudentLabHistoryRepository.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/repository/StudentRepository.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentService.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/service/AcademicResetService.java \
    backend/src/test/java/com/arcx/ctfplatform/students/migration/V68MigrationSafetyTest.java \
    backend/src/test/java/com/arcx/ctfplatform/academic/service/AcademicResetServiceTest.java
  git commit -m "feat(backend): add student_lab_history schema, safe V68 backfill, and cleanup hooks"
  ```

---

### Task 2: Runtime Lab History Recording in `LabScoreService`, `GradebookService` & `StudentImportService`

**Files:**
- Modify: `backend/src/main/java/com/arcx/ctfplatform/students/service/lab/LabScoreService.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/gradebook/GradebookService.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentImportService.java:489-502`
- Test: `backend/src/test/java/com/arcx/ctfplatform/students/service/lab/LabScoreServiceTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/academic/gradebook/GradebookServiceTest.java`

**Interfaces:**
- Consumes: `LabHistorySource`, `StudentLabHistory`, `StudentLabHistoryRepository` (Task 1).
- Produces on `LabScoreService`:
  - `public void setStudentLabHistoryRepository(StudentLabHistoryRepository repo)` (`@Autowired(required = false)`)
  - `public void recordLabHistory(Student student, int labNumber, LabHistorySource source, Double oldScore, Double newScore, double delta, Boolean oldAccepted, Boolean newAccepted, String reason, UUID actorUserId, String actorName)`
  - `public void recordLab(UUID studentId, int labNumber, double rawScore, double defenseScore, double penaltyCoefficient, boolean recordHistory)`
  - `public void recordLab(UUID studentId, int labNumber, double score, boolean accepted, LabHistorySource source, String reason)`
  - Package/public helper `public record ActorInfo(UUID userId, String displayName) {}` and `public ActorInfo resolveCurrentActor()` (uses `SecurityContextHolder`; returns `userId` and full name/username, or `"Система"` when unauthenticated).

- [ ] **Step 1: Write failing tests in `LabScoreServiceTest.java` and `GradebookServiceTest.java`**
  - `LabScoreServiceTest`:
    - `recordLabHistory` skips saving when `Math.abs(delta) < 0.005 && Objects.equals(oldAccepted, newAccepted)` (no-op).
    - `recordLab(studentId, 3, 10.0, true, LabHistorySource.IMPORT, "Импорт ведомости")` saves one `StudentLabHistory` with `source=IMPORT`, `oldScore=0`, `newScore=10`, `delta=10`, `newAccepted=true`.
    - `setEligibility(studentId, true)` saves `ADMIN_CREDIT` only for labs whose `accepted` changed from `false` to `true` (does not log already-accepted labs).
  - `GradebookServiceTest`:
    - `updateStudentGradebook` logs `GRADEBOOK` once per lab where `score` or `accepted` changed, and 0 entries for unchanged labs.
    - `updateLabDetail` logs **exactly 1** `DEFENSE` entry (not 2) containing execution score, defense score, and penalty coefficient in `reason`, reflecting any `acceptedOverride`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.service.lab.LabScoreServiceTest" --tests "com.arcx.ctfplatform.academic.gradebook.GradebookServiceTest"`
  Expected: FAIL (new methods missing).

- [ ] **Step 3: Implement history recording in `LabScoreService`, `GradebookService`, and `StudentImportService`**
  - In `LabScoreService`:
    - Keep the 4-arg constructor unchanged; inject `StudentLabHistoryRepository` via `@Autowired(required = false)` + setter.
    - `recordLabHistory(...)` validates `student != null && studentLabHistoryRepository != null && labNumber >= 1 && labNumber <= 8`, skips no-op changes (`Math.abs(delta) < 0.005 && Objects.equals(oldAccepted, newAccepted)`), rounds scores/delta to 2 decimals (`BigDecimal.HALF_UP`), defaults blank `reason` to `"Изменение оценки ЛР"`, defaults blank `actorName` to `"Система"` for system sources or `"Администратор"` otherwise.
    - Add `recordLab(UUID, int, double, double, double, boolean recordHistory)` overload; existing 5-arg `recordLab` delegates with `true` (`DEFENSE`).
    - Add `recordLab(UUID, int, double, boolean, LabHistorySource source, String reason)` overload; existing 4-arg `recordLab` delegates with `GRADEBOOK`.
    - In `setEligibility`, track `boolean prevAccepted` before updating and log `ADMIN_CREDIT` / `ADMIN_REVOKE` when `prevAccepted != isEligible` (or when newly creating a lab row).
  - In `GradebookService`:
    - Keep the 12-arg constructor unchanged.
    - In `updateStudentGradebook`, capture `oldScore` and `oldAccepted` per lab before saving, and call `labScoreService.recordLabHistory(..., LabHistorySource.GRADEBOOK, ...)` when `scoreChanged || acceptedChanged`.
    - In `updateLabDetail`, capture `oldScore` and `oldAccepted` from `studentLabRepository` before mutation, call `labScoreService.recordLab(req.studentId(), req.labNumber(), req.rawScore(), req.defenseScore(), penalty, false)`, apply optional `acceptedOverride`, and call `labScoreService.recordLabHistory(..., LabHistorySource.DEFENSE, ...)` once with `"Выполнение X/maxX, защита Y/maxY, коэфф. Z"` (plus note if `acceptedOverride != null`).
  - In `StudentImportService`:
    - Replace `labScoreService.recordLab(student.getId(), labNum, clamped, accepted);` with `labScoreService.recordLab(student.getId(), labNum, clamped, accepted, LabHistorySource.IMPORT, "Импорт ведомости");`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.service.lab.LabScoreServiceTest" --tests "com.arcx.ctfplatform.academic.gradebook.GradebookServiceTest"`
  Expected: PASS

- [ ] **Step 5: Commit**
  ```bash
  git add backend/src/main/java/com/arcx/ctfplatform/students/service/lab/LabScoreService.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/gradebook/GradebookService.java \
    backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentImportService.java \
    backend/src/test/java/com/arcx/ctfplatform/students/service/lab/LabScoreServiceTest.java \
    backend/src/test/java/com/arcx/ctfplatform/academic/gradebook/GradebookServiceTest.java
  git commit -m "feat(backend): record lab history in gradebook, defense calculator, and import"
  ```

---

### Task 3: Runtime Lab History Recording in «Додеп» Games

**Files:**
- Modify: `backend/src/main/java/com/arcx/ctfplatform/lottery/service/LotteryService.java:592-601,820-829,1092-1141`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/lottery/service/RoundScores.java:75-130`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/lottery/service/DropService.java:335-343,405-415,447-461`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/poker/PokerExchange.java:130-149`
- Test: `backend/src/test/java/com/arcx/ctfplatform/lottery/service/LabHistoryGamesTest.java`

**Interfaces:**
- Consumes: `LabHistorySource`, `LabScoreService.recordLabHistory(...)` (Tasks 1–2).
- Produces on `LotteryService`:
  - `public double applyLabMutation(Student student, int labNum, double targetScore, boolean isPenaltyOrStake, LabHistorySource source, String reason)`
  - `public double applyLabMutation(Student student, int labNum, double targetScore, boolean isPenaltyOrStake, boolean fullCredit, LabHistorySource source, String reason)`
  - `public void awardFullLabCredit(Student student, int labNum, LabHistorySource source, String reason)`
  - Existing `applyLabMutation(Student, int, double, boolean)` and `awardFullLabCredit(Student, int)` remain as delegating overloads (defaulting to `LabHistorySource.LOTTERY`).
- Produces in `RoundScores`:
  - `static LabHistorySource resolveLabHistorySource(DistributableRound r)` (`BlackjackRound -> BLACKJACK`, `RouletteSpin -> ROULETTE`, `SlotRound -> SLOTS`, `CrashRound -> CRASH`, fallback `LOTTERY`).

- [ ] **Step 1: Write failing tests in `LabHistoryGamesTest.java`**
  - Verify `RoundScores.resolveLabHistorySource` maps all 4 round entity types correctly.
  - Verify `LotteryService.applyLabMutation(student, 2, 12.0, false, LabHistorySource.BLACKJACK, "Блэкджек «Додеп»")` writes **1** `StudentLabHistory` row with `source=BLACKJACK`, `actorName="Система"`, exact `oldScore`, `newScore`, `delta`, and `oldAccepted`/`newAccepted`.
  - Verify `LotteryService.applyLabMutation` with `source=POKER` and `fullCredit=false` does not grant acceptance automatically; and when `awardFullLabCredit(..., DROP, ...)` runs, it records `newAccepted=true`.
  - Verify `PokerExchange.changeLab` restoring lost credit (`recoverable == true && !req.deposit && passes`) writes **exactly 1** `POKER` history entry whose `newAccepted` is `true` (not 2 entries).

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.lottery.service.LabHistoryGamesTest"`
  Expected: FAIL (overloads missing).

- [ ] **Step 3: Add history-aware overloads to `LotteryService` and wire `RoundScores`, `DropService`, and `PokerExchange`**
  - In `LotteryService`:
    - Inside the private core `applyLabMutation(..., boolean fullCredit, LabHistorySource source, String reason)` capture `oldAccepted = existingLab != null && existingLab.isAccepted()` (or `false` for new) and `oldScore`, save `StudentLab`, then call `labScoreService.recordLabHistory(student, labNum, source, oldScore, clampedScore, actualDelta, oldAccepted, lab.isAccepted(), reason, null, "Система")`.
    - For wheel stake debit (`case LAB`): pass `LabHistorySource.LOTTERY`, `"Ставка в лотерее «Додеп»"`.
    - For wheel target award/penalty (`case LAB`): pass `LabHistorySource.LOTTERY`, `isSub ? "Штраф в лотерее «Додеп»" : "Приз в лотерее «Додеп»"` (append `" (автовыбор)"` if `autoApplied`).
  - In `RoundScores`:
    - In `settle` (`case LAB`): pass `resolveLabHistorySource(r)`, `game + " «Додеп»"`.
    - In `transfer` (`case LAB`): pass `resolveLabHistorySource(r)`, `game + " «Додеп» (перенос остатка)"`.
  - In `DropService`:
    - Payment debit: `LabHistorySource.DROP`, `"Оплата кейса «" + box.title() + "» (CTF-drop)"`.
    - Reset (`LAB_ALL`/`BOTH_ALL`/`LAB_ONE`): pass `boxTitle` into `resetScores(...)`, log `LabHistorySource.DROP`, `"Обнуление ЛР из кейса «" + boxTitle + "» (CTF-drop)"`.
    - Point prize (`ADD_LAB`/`SUB_LAB`): `LabHistorySource.DROP`, `"Приз кейса «" + pending.title() + "» (CTF-drop)"`.
    - Full credit (`LAB_MAX`): `awardFullLabCredit(student, target, LabHistorySource.DROP, "Полный зачёт из кейса «" + pending.title() + "» (CTF-drop)")`.
  - In `PokerExchange`:
    - Pass `restoreAccepted = recoverable && !req.deposit && passes` into the `LotteryService.applyLabMutation` overload that accepts `boolean fullCredit` so the `StudentLab.accepted = true` change and the single `POKER` history entry happen atomically in one call. Reason: `req.deposit ? "Обмен баллов ЛР на фишки покера" : (lot != null ? "Возврат взноса из покера в ЛР" : "Вывод выигрыша из покера в ЛР")`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.lottery.service.LabHistoryGamesTest"`
  Expected: PASS

- [ ] **Step 5: Commit**
  ```bash
  git add backend/src/main/java/com/arcx/ctfplatform/lottery/service/LotteryService.java \
    backend/src/main/java/com/arcx/ctfplatform/lottery/service/RoundScores.java \
    backend/src/main/java/com/arcx/ctfplatform/lottery/service/DropService.java \
    backend/src/main/java/com/arcx/ctfplatform/poker/PokerExchange.java \
    backend/src/test/java/com/arcx/ctfplatform/lottery/service/LabHistoryGamesTest.java
  git commit -m "feat(backend): log lab history from lottery, games, drop, and poker"
  ```

---

### Task 4: Student & Admin Labs Overview + Credit Management REST API

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/LabHistoryEntryDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/LabDetailItemDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/StudentLabsOverviewDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/AdminStudentLabSummaryDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/LabCreditUpdateRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/AcceptAllScoredLabsRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/service/lab/StudentLabManagementService.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/controller/lab/StudentLabsController.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/students/controller/lab/AdminLabsController.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/students/service/lab/StudentLabManagementServiceTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/students/controller/lab/LabsControllersTest.java`

**Interfaces:**
- Consumes: `LabHistorySource`, `StudentLabHistory`, `StudentLabHistoryRepository`, `LabScoreService` (Tasks 1–2).
- Produces exact DTO records:
  - `LabHistoryEntryDto(UUID id, int labNumber, String source, double oldScore, double newScore, double delta, Boolean oldAccepted, Boolean newAccepted, String reason, UUID actorUserId, String actorName, Instant createdAt)` (with `oldScore`/`newScore` nullable as `Double`)
  - `LabDetailItemDto(int labNumber, double score, double maxScore, double rawScore, double maxRawScore, double defenseScore, double maxDefenseScore, double penaltyCoefficient, boolean accepted, String status, List<LabHistoryEntryDto> history)` where `status` is `"accepted"`, `"needs_confirm"`, or `"not_started"` (`accepted ? "accepted" : (score > 0 ? "needs_confirm" : "not_started")`)
  - `StudentLabsOverviewDto(UUID studentId, String fullName, String studentCode, UUID groupId, String groupName, String studentStatus, double totalScore, double maxTotalScore, double lPercent, int acceptedLabsCount, int pendingConfirmationCount, int notStartedCount, boolean isEligible, List<LabDetailItemDto> labs)`
  - `AdminStudentLabSummaryDto(UUID studentId, String fullName, String studentCode, UUID groupId, String groupName, String status, double totalScore, double lPercent, int acceptedLabsCount, int pendingConfirmationCount, int notStartedCount, boolean isEligible, List<LabCellSummary> labs)` where `record LabCellSummary(int labNumber, double score, double maxScore, boolean accepted, String status) {}`
  - `LabCreditUpdateRequest(@NotNull Boolean accepted, @Size(max = 500) String reason)`
  - `AcceptAllScoredLabsRequest(@Size(max = 500) String reason)`
- Produces endpoints:
  - `GET /api/labs/me` (`@PreAuthorize("hasRole('STUDENT')")`) → `200 StudentLabsOverviewDto` or `404`
  - `GET /api/admin/labs/students` (`@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")`, optional `?groupId=UUID`) → `List<AdminStudentLabSummaryDto>`
  - `GET /api/admin/labs/students/{studentId}` → `StudentLabsOverviewDto`
  - `PUT /api/admin/labs/students/{studentId}/labs/{labNumber}/credit` → `StudentLabsOverviewDto`
  - `POST /api/admin/labs/students/{studentId}/accept-all-scored` → `StudentLabsOverviewDto`

- [ ] **Step 1: Write failing tests in `StudentLabManagementServiceTest.java` and `LabsControllersTest.java`**
  - `StudentLabManagementServiceTest`:
    - `getStudentLabsOverviewForStudent` hides `actorUserId` (`null`) and converts non-system `actorName` to `"Преподаватель"` and system/game sources to `"Система"`.
    - `getStudentLabsOverviewForAdmin` preserves real `actorUserId` and `actorName`.
    - `getAdminStudentsSummary` sorts students alphabetically using `Collator("ru-RU")` (`Абрамов`, `Егоров`, `Ёлкин`, `Яковлев`) and computes `pendingConfirmationCount` accurately.
    - `updateLabCredit` resets `LabScore.manualEligibilityOverride = false`, preserves `LabScore.manualScoreOverride = true` and existing `score`/`rawScore`/`defenseScore`/`penaltyCoefficient`, recalculates `isEligible` by `8/8`, logs `ADMIN_CREDIT`/`ADMIN_REVOKE`, logs audit event, and calls `broadcastAfterBulkUpdate()`.
    - `acceptAllScoredLabs` uses the same shared helper to accept only labs with `score > 0 && !accepted`, resets `manualEligibilityOverride = false`, preserves `manualScoreOverride = true`, writes one `ADMIN_CREDIT` row per newly accepted lab, and broadcasts once.
  - `LabsControllersTest`:
    - `GET /api/labs/me` returns `404` when `resolveStudentIdForAuth` returns `null` (unbound / `PENDING_BINDING_VERIFICATION` / `BLOCKED`), and `200` when active student resolved.
    - `PUT /api/admin/labs/students/{studentId}/labs/9/credit` returns `400` for invalid `labNumber`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.service.lab.StudentLabManagementServiceTest" --tests "com.arcx.ctfplatform.students.controller.lab.LabsControllersTest"`
  Expected: FAIL (classes not found).

- [ ] **Step 3: Create DTOs, `StudentLabManagementService`, `StudentLabsController`, and `AdminLabsController`**
  - `StudentLabManagementService` extracts a private `recalculateEligibilityAndSave(Student student, List<StudentLab> labs)` helper used by both `updateLabCredit` and `acceptAllScoredLabs`:
    - loads or creates `LabScore`, sets `manualEligibilityOverride = false`, sets `eligible = areAllEightLabsAccepted(labs)`, leaves `score` and `manualScoreOverride` untouched when `manualScoreOverride` is `true` (otherwise updates `score` to rounded sum of labs).
  - Both credit endpoints log to `AuditService` (if present) and call `labScoreService.broadcastAfterBulkUpdate()` once at the end.
  - `StudentLabManagementService.resolveLabStatus(double score, boolean accepted)` matches the frontend status strings: `"accepted"`, `"needs_confirm"`, `"not_started"`.
  - Use `LabScoreService.LAB_SPECS` for all 8 labs (`maxTotal = 143.0`).

- [ ] **Step 4: Run tests to verify pass**
  Run: `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.service.lab.StudentLabManagementServiceTest" --tests "com.arcx.ctfplatform.students.controller.lab.LabsControllersTest"`
  Expected: PASS

- [ ] **Step 5: Commit**
  ```bash
  git add backend/src/main/java/com/arcx/ctfplatform/students/dto/lab/ \
    backend/src/main/java/com/arcx/ctfplatform/students/service/lab/StudentLabManagementService.java \
    backend/src/main/java/com/arcx/ctfplatform/students/controller/lab/StudentLabsController.java \
    backend/src/main/java/com/arcx/ctfplatform/students/controller/lab/AdminLabsController.java \
    backend/src/test/java/com/arcx/ctfplatform/students/service/lab/StudentLabManagementServiceTest.java \
    backend/src/test/java/com/arcx/ctfplatform/students/controller/lab/LabsControllersTest.java
  git commit -m "feat(backend): add student and admin labs overview and credit endpoints"
  ```

---

### Task 5: Frontend Labs API Client, Shared History UI & Redesigned `ParticipantLabsPage`

**Files:**
- Create: `frontend/src/shared/api/services/labs.ts`
- Create: `frontend/src/features/labs/labSourceMeta.ts`
- Create: `frontend/src/features/labs/LabHistoryPanel.tsx`
- Create: `frontend/src/features/labs/ParticipantLabsView.tsx`
- Modify: `frontend/src/pages/ParticipantPages.tsx:1338-1507`
- Test: `frontend/src/features/labs/ParticipantLabsView.test.tsx`

**Interfaces:**
- Consumes: backend endpoints from Task 4 (`/api/labs/me`, `/api/admin/labs/**`).
- Produces:
  - `labsApi` in `frontend/src/shared/api/services/labs.ts` with exact types matching Task 4 DTOs:
    - `LabStatus = "accepted" | "needs_confirm" | "not_started"`
    - `LabHistoryEntryDto`, `LabDetailItemDto`, `StudentLabsOverviewDto`, `AdminLabCellSummary`, `AdminStudentLabSummaryDto`
    - `getMyLabs(): Promise<StudentLabsOverviewDto | null>` (returns `null` on `404` / `ApiError` status `404`)
    - `getAdminStudents(groupId?: string): Promise<AdminStudentLabSummaryDto[]>`
    - `getAdminStudentLabs(studentId: string): Promise<StudentLabsOverviewDto>`
    - `updateLabCredit(studentId: string, labNumber: number, accepted: boolean, reason?: string): Promise<StudentLabsOverviewDto>`
    - `acceptAllScoredLabs(studentId: string, reason?: string): Promise<StudentLabsOverviewDto>`
  - `LAB_SOURCE_META` map and `LabStatusBadge` helper in `labSourceMeta.ts` covering all 12 `LabHistorySource` values using semantic Tailwind tokens (no hardcoded dark/light colors).
  - `LabHistoryPanel` props: `{ history: LabHistoryEntryDto[]; hasScoreOrAccepted: boolean; emptyNote?: string }` — renders chronological entries or the exact message `"Оценка выставлена до включения детального журнала изменений"` when `history.length === 0 && hasScoreOrAccepted`.

- [ ] **Step 1: Write failing tests in `ParticipantLabsView.test.tsx`**
  - Renders 3 KPI cards (`143.00 / 143.00`, `0 / 8`, `Нет допуска`) and does **not** render the duplicated `"Ведомость ЛР 1–8 и КТ 1–4 (по регламенту)"` tab button.
  - Filters lab cards by `Ожидают зачёта`, `Не сдано`, `Зачтено`, `Все`.
  - Clicking a lab card shows its breakdown (`Выполнение`, `Защита`) and history entries (source badge, delta, `oldScore → newScore`, reason).
  - When a lab has `score > 0` and `history: []`, displays `"Оценка выставлена до включения детального журнала изменений"`.
  - When `labsApi.getMyLabs()` returns `null` (unbound / pending student), displays a clean empty state without crashing.

- [ ] **Step 2: Run test to verify failure**
  Run: `cd frontend && npx vitest run src/features/labs/ParticipantLabsView.test.tsx`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement `labs.ts`, `labSourceMeta.ts`, `LabHistoryPanel.tsx`, `ParticipantLabsView.tsx`, and update `ParticipantPages.tsx`**
  - Keep all colors on project semantic tokens (`bg-surface`, `bg-muted`, `border-border`, `text-foreground`, `text-muted-foreground`, `text-primary`, `text-success`, `text-warning`, `text-danger`) so all 4 themes render cleanly.
  - In `ParticipantPages.tsx`, replace the body of `ParticipantLabsPage` with `return <ParticipantLabsView />;`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `cd frontend && npx vitest run src/features/labs/ParticipantLabsView.test.tsx`
  Expected: PASS

- [ ] **Step 5: Commit**
  ```bash
  git add frontend/src/shared/api/services/labs.ts \
    frontend/src/features/labs/labSourceMeta.ts \
    frontend/src/features/labs/LabHistoryPanel.tsx \
    frontend/src/features/labs/ParticipantLabsView.tsx \
    frontend/src/features/labs/ParticipantLabsView.test.tsx \
    frontend/src/pages/ParticipantPages.tsx
  git commit -m "feat(frontend): redesign participant labs page with status filters and history"
  ```

---

### Task 6: Frontend Admin Labs Tab in `AdminRatingPage`, Navigation Cleanup & Redirect

**Files:**
- Create: `frontend/src/features/labs/AdminLabsCreditsTab.tsx`
- Modify: `frontend/src/pages/AdminPages.tsx` (in `AdminRatingPage` around lines 2935–3105 and `AdminLabsPage` at line 3722)
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx:72-81`
- Modify: `frontend/src/app/router.tsx:75-77,161`
- Test: `frontend/src/features/labs/AdminLabsCreditsTab.test.tsx`
- Modify: `frontend/src/widgets/AppLayout/AppLayout.test.tsx:53-85`
- Modify: `frontend/src/pages/AdminRatingPage.test.tsx`
- Modify: `frontend/src/pages/LabsSorting.test.tsx`

**Interfaces:**
- Consumes: `labsApi`, `LabHistoryPanel`, `LabStatusBadge` (Task 5), `groupsApi`, `compareStudentNames`.
- Produces:
  - `AdminLabsCreditsTab` component (no required props)
  - `AdminRatingPage({ initialTab }?: { initialTab?: "gradebook" | "labs" | "ctf" })`: safely reads `?tab=labs` from `window.location.search` (no hard `useSearchParams()` dependency that would throw when rendered outside `<MemoryRouter>` in existing unit tests), renders 3 tabs:
    - `"Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)"`
    - `"Лабораторные и зачёты"`
    - `"Табло CTF и корректировки баллов"`

- [ ] **Step 1: Write failing tests in `AdminLabsCreditsTab.test.tsx` and update `AppLayout.test.tsx`, `AdminRatingPage.test.tsx`, `LabsSorting.test.tsx`**
  - `AdminLabsCreditsTab.test.tsx`:
    - Displays student list sorted alphabetically (`compareStudentNames` / `ru-RU`).
    - Filters by search query (ФИО/шифр/группа), group select, and `"Ждут зачёта"` checkbox.
    - Selecting a student loads `labsApi.getAdminStudentLabs(studentId)` and displays all 8 labs + history for selected lab.
    - Clicking `"Поставить зачёт"` / `"Снять зачёт"` calls `labsApi.updateLabCredit(studentId, labNumber, !accepted, note)` and updates counts/eligibility/history immediately.
    - Clicking `"Зачесть все с баллами"` calls `labsApi.acceptAllScoredLabs(studentId, note)`.
  - `AppLayout.test.tsx`: update admin link count from `17` to `16` and assert `/admin/labs` link is absent.
  - `AdminRatingPage.test.tsx`: verify all 3 tabs render without a Router wrapper, and `?tab=labs` (via `initialTab="labs"` or `window.history.replaceState`) opens `AdminLabsCreditsTab`.
  - `LabsSorting.test.tsx`: update to assert alphabetical sorting in `AdminLabsCreditsTab` and personal labs rendering in `ParticipantLabsPage`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `cd frontend && npx vitest run src/features/labs/AdminLabsCreditsTab.test.tsx src/widgets/AppLayout/AppLayout.test.tsx src/pages/AdminRatingPage.test.tsx src/pages/LabsSorting.test.tsx`
  Expected: FAIL

- [ ] **Step 3: Implement `AdminLabsCreditsTab.tsx`, update `AdminPages.tsx`, `AppLayout.tsx`, and `router.tsx`**
  - `AdminLabsCreditsTab`: master-detail layout with left column (search, group filter, `"Ждут зачёта"` checkbox, student cards) and right column (student header + `"Зачесть все с баллами (N)"` button, 8-lab selector grid, detail card with optional note input, `"Поставить зачёт"` / `"Снять зачёт"` button, and `LabHistoryPanel`). Responsive on narrow screens.
  - `AdminPages.tsx`: add `"labs"` tab to `AdminRatingPage` with safe `window.location.search` initialization; remove the old `AdminLabsManagerPage` duplicate UI (keep `export const AdminLabsPage = () => <AdminRatingPage initialTab="labs" />;` only if referenced elsewhere, otherwise `router.tsx` redirects directly).
  - `AppLayout.tsx`: remove `{ to: "/admin/labs", label: "Лабораторные", icon: FlaskConical }` from `adminGroups`.
  - `router.tsx`: import `Navigate` from `react-router-dom` and route `{ path: "labs", element: <Navigate to="/admin/rating?tab=labs" replace /> }`.

- [ ] **Step 4: Run targeted tests, full frontend typecheck/build, and full affected backend tests**
  Run:
  - `cd frontend && npx vitest run src/features/labs/ src/widgets/AppLayout/AppLayout.test.tsx src/pages/AdminRatingPage.test.tsx src/pages/LabsSorting.test.tsx src/pages/ParticipantRatingPage.test.tsx && npm run build`
  - `cd backend && ./gradlew test --tests "com.arcx.ctfplatform.students.*" --tests "com.arcx.ctfplatform.academic.gradebook.*" --tests "com.arcx.ctfplatform.academic.service.AcademicResetServiceTest" --tests "com.arcx.ctfplatform.lottery.service.LabHistoryGamesTest"`
  Expected: PASS and clean build.

- [ ] **Step 5: Commit**
  ```bash
  git add frontend/src/features/labs/AdminLabsCreditsTab.tsx \
    frontend/src/features/labs/AdminLabsCreditsTab.test.tsx \
    frontend/src/pages/AdminPages.tsx \
    frontend/src/widgets/AppLayout/AppLayout.tsx \
    frontend/src/widgets/AppLayout/AppLayout.test.tsx \
    frontend/src/app/router.tsx \
    frontend/src/pages/AdminRatingPage.test.tsx \
    frontend/src/pages/LabsSorting.test.tsx
  git commit -m "feat(frontend): move admin labs and credits tab into rating page"
  ```
